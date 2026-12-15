from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.models import Category, MovementType, Product, Supplier
from app.repositories import product_queries
from app.repositories.product_queries import ProductFilters
from app.schemas.common import SortOrder
from app.schemas.product import (
    ProductArchiveResponse,
    ProductCreateRequest,
    ProductResponse,
    ProductSortField,
    ProductUpdateRequest,
)
from app.services import stock_service

logger = logging.getLogger(__name__)


def _get_product_or_404(
    session: Session,
    organization_id: UUID,
    product_id: UUID,
) -> Product:
    product = product_queries.get_product(session, organization_id, product_id)
    if product is None:
        raise NotFoundError("product_not_found", "Product not found")
    return product


def _lock_product(session: Session, organization_id: UUID, product_id: UUID) -> Product:
    product = session.scalar(
        select(Product)
        .where(Product.id == product_id, Product.organization_id == organization_id)
        .with_for_update()
    )
    if product is None:
        raise NotFoundError("product_not_found", "Product not found")
    return product


def _validate_category(session: Session, organization_id: UUID, category_id: UUID) -> None:
    category = session.scalar(
        select(Category.id).where(
            Category.id == category_id,
            Category.organization_id == organization_id,
        )
    )
    if category is None:
        raise BadRequestError("invalid_category", "Category does not exist")


def _validate_supplier(
    session: Session,
    organization_id: UUID,
    supplier_id: UUID | None,
) -> None:
    if supplier_id is None:
        return
    supplier = session.scalar(
        select(Supplier.id).where(
            Supplier.id == supplier_id,
            Supplier.organization_id == organization_id,
        )
    )
    if supplier is None:
        raise BadRequestError("invalid_supplier", "Supplier does not exist")


def _ensure_sku_available(
    session: Session,
    organization_id: UUID,
    sku: str,
    *,
    exclude_product_id: UUID | None = None,
) -> None:
    statement = select(Product.id).where(
        Product.organization_id == organization_id,
        func.lower(Product.sku) == sku.lower(),
    )
    if exclude_product_id is not None:
        statement = statement.where(Product.id != exclude_product_id)
    if session.scalar(statement) is not None:
        raise ConflictError("sku_taken", "SKU is already in use", {"sku": sku})


def _ensure_barcode_available(
    session: Session,
    organization_id: UUID,
    barcode: str | None,
    *,
    exclude_product_id: UUID | None = None,
) -> None:
    if barcode is None:
        return
    statement = select(Product.id).where(
        Product.organization_id == organization_id,
        Product.barcode == barcode,
    )
    if exclude_product_id is not None:
        statement = statement.where(Product.id != exclude_product_id)
    if session.scalar(statement) is not None:
        raise ConflictError(
            "barcode_taken",
            "Barcode is already in use",
            {"barcode": barcode},
        )


def get_product_response(
    session: Session,
    organization_id: UUID,
    product_id: UUID,
) -> ProductResponse:
    return product_queries.product_to_response(
        _get_product_or_404(session, organization_id, product_id)
    )


def list_products(
    session: Session,
    filters: ProductFilters,
    params: PageParams,
    *,
    sort_by: ProductSortField = "name",
    sort_order: SortOrder = "asc",
) -> tuple[list[ProductResponse], int]:
    products, total = product_queries.list_products(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
        offset=params.offset,
        limit=params.page_size,
    )
    return [product_queries.product_to_response(product) for product in products], total


def create_product(
    session: Session,
    *,
    organization_id: UUID,
    user_id: UUID,
    payload: ProductCreateRequest,
) -> ProductResponse:
    _validate_category(session, organization_id, payload.category_id)
    _validate_supplier(session, organization_id, payload.supplier_id)
    _ensure_sku_available(session, organization_id, payload.sku)
    _ensure_barcode_available(session, organization_id, payload.barcode)

    product = Product(
        organization_id=organization_id,
        name=payload.name,
        sku=payload.sku,
        barcode=payload.barcode,
        description=payload.description,
        category_id=payload.category_id,
        supplier_id=payload.supplier_id,
        quantity=0,
        min_stock=payload.min_stock,
        cost_price=payload.cost_price,
        selling_price=payload.selling_price,
    )
    session.add(product)
    session.flush()

    if payload.initial_quantity > 0:
        product.quantity = payload.initial_quantity
        stock_service.add_movement_record(
            session,
            product=product,
            movement_type=MovementType.IN,
            quantity=payload.initial_quantity,
            previous_quantity=0,
            new_quantity=payload.initial_quantity,
            reason="Initial stock",
            notes="Initial quantity on product creation",
            user_id=user_id,
            supplier_id=product.supplier_id,
        )

    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "product_conflict",
            "SKU or barcode is already in use",
        ) from exc

    logger.info(
        "product.created",
        extra={
            "organization_id": str(organization_id),
            "product_id": str(product.id),
            "initial_quantity": payload.initial_quantity,
            "user_id": str(user_id),
        },
    )
    return get_product_response(session, organization_id, product.id)


def update_product(
    session: Session,
    *,
    organization_id: UUID,
    product_id: UUID,
    user_id: UUID,
    payload: ProductUpdateRequest,
) -> ProductResponse:
    product = _lock_product(session, organization_id, product_id)
    fields = payload.model_fields_set

    if "category_id" in fields and payload.category_id is not None:
        _validate_category(session, organization_id, payload.category_id)
        product.category_id = payload.category_id
    if "supplier_id" in fields:
        _validate_supplier(session, organization_id, payload.supplier_id)
        product.supplier_id = payload.supplier_id
    if "sku" in fields and payload.sku is not None:
        _ensure_sku_available(
            session,
            organization_id,
            payload.sku,
            exclude_product_id=product.id,
        )
        product.sku = payload.sku
    if "barcode" in fields:
        _ensure_barcode_available(
            session,
            organization_id,
            payload.barcode,
            exclude_product_id=product.id,
        )
        product.barcode = payload.barcode
    if "name" in fields and payload.name is not None:
        product.name = payload.name
    if "description" in fields:
        product.description = payload.description
    if "min_stock" in fields and payload.min_stock is not None:
        product.min_stock = payload.min_stock
    if "cost_price" in fields and payload.cost_price is not None:
        product.cost_price = payload.cost_price
    if "selling_price" in fields and payload.selling_price is not None:
        product.selling_price = payload.selling_price

    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "product_conflict",
            "SKU or barcode is already in use",
        ) from exc

    logger.info(
        "product.updated",
        extra={
            "organization_id": str(organization_id),
            "product_id": str(product_id),
            "user_id": str(user_id),
            "fields": sorted(fields),
        },
    )
    return get_product_response(session, organization_id, product_id)


def archive_product(
    session: Session,
    *,
    organization_id: UUID,
    product_id: UUID,
    user_id: UUID,
) -> ProductArchiveResponse:
    product = _lock_product(session, organization_id, product_id)
    if product.archived_at is not None:
        return ProductArchiveResponse(archived=True, archived_at=product.archived_at)
    if product.quantity > 0:
        raise ConflictError(
            "product_has_stock",
            "Product cannot be archived while stock remains",
            {"quantity": product.quantity},
        )

    product.archived_at = datetime.now(UTC)
    session.commit()
    logger.info(
        "product.archived",
        extra={
            "organization_id": str(organization_id),
            "product_id": str(product_id),
            "user_id": str(user_id),
        },
    )
    return ProductArchiveResponse(archived=True, archived_at=product.archived_at)


def restore_product(
    session: Session,
    *,
    organization_id: UUID,
    product_id: UUID,
    user_id: UUID,
) -> ProductResponse:
    product = _lock_product(session, organization_id, product_id)
    if product.archived_at is not None:
        product.archived_at = None
        session.commit()
        logger.info(
            "product.restored",
            extra={
                "organization_id": str(organization_id),
                "product_id": str(product_id),
                "user_id": str(user_id),
            },
        )
    return get_product_response(session, organization_id, product_id)
