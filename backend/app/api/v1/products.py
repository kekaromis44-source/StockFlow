from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Query, Response, UploadFile, status

from app.api.deps import CurrentContext, DbSession, ManagerContext, PageParamsDep
from app.core.errors import AppError
from app.core.pagination import build_page
from app.models.enums import ProductStatus
from app.repositories.product_queries import ProductFilters
from app.schemas.common import Page, SortOrder
from app.schemas.product import (
    CsvImportResult,
    ProductArchiveResponse,
    ProductCreateRequest,
    ProductResponse,
    ProductSortField,
    ProductUpdateRequest,
)
from app.services import csv_service, product_service

router = APIRouter(prefix="/products", tags=["products"])


def _filters(
    context: CurrentContext,
    *,
    q: str | None,
    category_id: UUID | None,
    supplier_id: UUID | None,
    status: ProductStatus | None,
    include_archived: bool,
) -> ProductFilters:
    return ProductFilters(
        organization_id=context.organization.id,
        q=q,
        category_id=category_id,
        supplier_id=supplier_id,
        status=status,
        include_archived=include_archived,
    )


@router.get(
    "",
    response_model=Page[ProductResponse],
    summary="List products with search, filters, sorting, and pagination",
)
def list_products(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    q: Annotated[str | None, Query(max_length=100)] = None,
    category_id: UUID | None = None,
    supplier_id: UUID | None = None,
    status: ProductStatus | None = None,
    include_archived: bool = False,
    sort_by: ProductSortField = "name",
    sort_order: SortOrder = "asc",
) -> Page[ProductResponse]:
    items, total = product_service.list_products(
        session,
        _filters(
            context,
            q=q,
            category_id=category_id,
            supplier_id=supplier_id,
            status=status,
            include_archived=include_archived,
        ),
        params,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return build_page(items, total, params)


@router.post(
    "",
    response_model=ProductResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a product with optional initial stock",
)
def create_product(
    payload: ProductCreateRequest,
    context: ManagerContext,
    session: DbSession,
) -> ProductResponse:
    return product_service.create_product(
        session,
        organization_id=context.organization.id,
        user_id=context.user.id,
        payload=payload,
    )


@router.get(
    "/export",
    summary="Export filtered products as CSV",
    response_class=Response,
)
def export_products(
    context: CurrentContext,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    category_id: UUID | None = None,
    supplier_id: UUID | None = None,
    status: ProductStatus | None = None,
    include_archived: bool = False,
    sort_by: ProductSortField = "name",
    sort_order: SortOrder = "asc",
) -> Response:
    csv_text = csv_service.export_products_csv(
        session,
        _filters(
            context,
            q=q,
            category_id=category_id,
            supplier_id=supplier_id,
            status=status,
            include_archived=include_archived,
        ),
        sort_by=sort_by,
        sort_order=sort_order,
    )
    filename = f"products-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}.csv"
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/import-template",
    summary="Download a CSV import template",
    response_class=Response,
)
def download_import_template(context: CurrentContext) -> Response:
    del context
    return Response(
        content=csv_service.import_template_csv(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="products-import-template.csv"'},
    )


@router.post(
    "/import",
    response_model=CsvImportResult,
    summary="Validate or commit a CSV product import",
)
async def import_products(
    context: ManagerContext,
    session: DbSession,
    file: Annotated[UploadFile, File()],
    dry_run: bool = Query(default=True),
) -> CsvImportResult:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise AppError(400, "invalid_file_type", "File must have a .csv extension")

    content = await file.read(csv_service.MAX_IMPORT_BYTES + 1)
    if len(content) > csv_service.MAX_IMPORT_BYTES:
        raise AppError(
            413,
            "file_too_large",
            "CSV file is too large",
            {"max_bytes": csv_service.MAX_IMPORT_BYTES},
        )

    return csv_service.import_products_csv(
        session,
        organization_id=context.organization.id,
        user_id=context.user.id,
        filename=file.filename,
        content=content,
        dry_run=dry_run,
    )


@router.get(
    "/{product_id}",
    response_model=ProductResponse,
    summary="Get a product",
)
def get_product(
    product_id: UUID,
    context: CurrentContext,
    session: DbSession,
) -> ProductResponse:
    return product_service.get_product_response(
        session,
        context.organization.id,
        product_id,
    )


@router.patch(
    "/{product_id}",
    response_model=ProductResponse,
    summary="Update product details (quantity is never changed here)",
)
def update_product(
    product_id: UUID,
    payload: ProductUpdateRequest,
    context: ManagerContext,
    session: DbSession,
) -> ProductResponse:
    return product_service.update_product(
        session,
        organization_id=context.organization.id,
        product_id=product_id,
        user_id=context.user.id,
        payload=payload,
    )


@router.delete(
    "/{product_id}",
    response_model=ProductArchiveResponse,
    summary="Archive a product (blocked while stock remains)",
)
def archive_product(
    product_id: UUID,
    context: ManagerContext,
    session: DbSession,
) -> ProductArchiveResponse:
    return product_service.archive_product(
        session,
        organization_id=context.organization.id,
        product_id=product_id,
        user_id=context.user.id,
    )


@router.post(
    "/{product_id}/restore",
    response_model=ProductResponse,
    summary="Restore an archived product",
)
def restore_product(
    product_id: UUID,
    context: ManagerContext,
    session: DbSession,
) -> ProductResponse:
    return product_service.restore_product(
        session,
        organization_id=context.organization.id,
        product_id=product_id,
        user_id=context.user.id,
    )
