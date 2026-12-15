from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentContext, DbSession, ManagerContext, PageParamsDep
from app.core.pagination import build_page
from app.models.enums import MovementType
from app.repositories.stock_queries import MovementFilters
from app.schemas.common import Page, SortOrder
from app.schemas.stock_movement import StockMovementResponse
from app.schemas.supplier import (
    SupplierCreateRequest,
    SupplierDetailResponse,
    SupplierResponse,
    SupplierSortField,
    SupplierUpdateRequest,
)
from app.services import stock_service, supplier_service

router = APIRouter(prefix="/suppliers", tags=["suppliers"])


@router.get(
    "",
    response_model=Page[SupplierResponse],
    summary="List suppliers with active product counts",
)
def list_suppliers(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    q: Annotated[str | None, Query(max_length=120)] = None,
    sort_by: SupplierSortField = "company_name",
    sort_order: SortOrder = "asc",
) -> Page[SupplierResponse]:
    items, total = supplier_service.list_suppliers(
        session,
        context.organization.id,
        params,
        q=q,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return build_page(items, total, params)


@router.post(
    "",
    response_model=SupplierDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a supplier",
)
def create_supplier(
    payload: SupplierCreateRequest,
    context: ManagerContext,
    session: DbSession,
) -> SupplierDetailResponse:
    return supplier_service.create_supplier(session, context.organization.id, payload)


@router.get(
    "/{supplier_id}",
    response_model=SupplierDetailResponse,
    summary="Get a supplier with product and stock-in statistics",
)
def get_supplier(
    supplier_id: UUID,
    context: CurrentContext,
    session: DbSession,
) -> SupplierDetailResponse:
    return supplier_service.get_supplier_detail(
        session,
        context.organization.id,
        supplier_id,
    )


@router.patch(
    "/{supplier_id}",
    response_model=SupplierDetailResponse,
    summary="Update a supplier",
)
def update_supplier(
    supplier_id: UUID,
    payload: SupplierUpdateRequest,
    context: ManagerContext,
    session: DbSession,
) -> SupplierDetailResponse:
    return supplier_service.update_supplier(
        session,
        context.organization.id,
        supplier_id,
        payload,
    )


@router.delete(
    "/{supplier_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an unreferenced supplier",
)
def delete_supplier(
    supplier_id: UUID,
    context: ManagerContext,
    session: DbSession,
) -> Response:
    supplier_service.delete_supplier(session, context.organization.id, supplier_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{supplier_id}/stock-ins",
    response_model=Page[StockMovementResponse],
    summary="List stock-in history attributed to a supplier",
)
def list_supplier_stock_ins(
    supplier_id: UUID,
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    date_from: date | None = None,
    date_to: date | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort_order: SortOrder = "desc",
) -> Page[StockMovementResponse]:
    supplier_service.get_supplier(session, context.organization.id, supplier_id)
    filters = MovementFilters(
        organization_id=context.organization.id,
        supplier_id=supplier_id,
        movement_type=MovementType.IN,
        date_from=date_from,
        date_to=date_to,
        timezone=context.organization.timezone,
        q=q,
    )
    items, total = stock_service.list_movements(
        session,
        filters,
        sort_order=sort_order,
        params=params,
    )
    return build_page(items, total, params)
