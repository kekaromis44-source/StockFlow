from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.validators import escape_like
from app.models import Product, ProductStatus
from app.schemas.common import SortOrder
from app.schemas.product import (
    CategoryRef,
    ProductResponse,
    ProductSortField,
    SupplierRef,
)


@dataclass(frozen=True, slots=True)
class ProductFilters:
    organization_id: UUID
    q: str | None = None
    category_id: UUID | None = None
    supplier_id: UUID | None = None
    status: ProductStatus | None = None
    include_archived: bool = False
    alerts_only: bool = False


def product_status(product: Product) -> ProductStatus:
    if product.quantity == 0:
        return ProductStatus.OUT_OF_STOCK
    if product.quantity <= product.min_stock:
        return ProductStatus.LOW_STOCK
    return ProductStatus.IN_STOCK


def _status_rank_expression() -> ColumnElement[int]:
    return case(
        (Product.quantity == 0, 0),
        (Product.quantity <= Product.min_stock, 1),
        else_=2,
    )


def _conditions(filters: ProductFilters) -> list:
    conditions = [Product.organization_id == filters.organization_id]
    if not filters.include_archived:
        conditions.append(Product.archived_at.is_(None))

    if filters.q and filters.q.strip():
        pattern = f"%{escape_like(filters.q.strip())}%"
        conditions.append(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.sku.ilike(pattern, escape="\\"),
                Product.barcode.ilike(pattern, escape="\\"),
            )
        )
    if filters.category_id is not None:
        conditions.append(Product.category_id == filters.category_id)
    if filters.supplier_id is not None:
        conditions.append(Product.supplier_id == filters.supplier_id)
    if filters.alerts_only:
        conditions.append(Product.quantity <= Product.min_stock)

    if filters.status is ProductStatus.OUT_OF_STOCK:
        conditions.append(Product.quantity == 0)
    elif filters.status is ProductStatus.LOW_STOCK:
        conditions.append(Product.quantity > 0)
        conditions.append(Product.quantity <= Product.min_stock)
    elif filters.status is ProductStatus.IN_STOCK:
        conditions.append(Product.quantity > 0)
        conditions.append(Product.quantity > Product.min_stock)

    return conditions


def _sort_expression(sort_by: ProductSortField) -> Any:
    sort_columns = {
        "name": Product.name,
        "sku": Product.sku,
        "quantity": Product.quantity,
        "min_stock": Product.min_stock,
        "cost_price": Product.cost_price,
        "selling_price": Product.selling_price,
        "total_value": Product.quantity * Product.cost_price,
        "status": _status_rank_expression(),
        "created_at": Product.created_at,
        "updated_at": Product.updated_at,
    }
    return sort_columns[sort_by]


def list_products(
    session: Session,
    filters: ProductFilters,
    *,
    sort_by: ProductSortField = "name",
    sort_order: SortOrder = "asc",
    offset: int | None = None,
    limit: int | None = None,
) -> tuple[list[Product], int]:
    conditions = _conditions(filters)
    total = session.scalar(select(func.count()).select_from(Product).where(*conditions)) or 0

    sort_expression = _sort_expression(sort_by)
    ordered = sort_expression.desc() if sort_order == "desc" else sort_expression.asc()
    ordering: tuple[Any, ...]
    if sort_by == "status":
        secondary = Product.quantity.asc() if sort_order == "asc" else Product.quantity.desc()
        ordering = (ordered, secondary, Product.name.asc(), Product.id.asc())
    else:
        ordering = (ordered, Product.id.asc())
    statement = (
        select(Product)
        .options(joinedload(Product.category), joinedload(Product.supplier))
        .where(*conditions)
        .order_by(*ordering)
    )
    if offset is not None:
        statement = statement.offset(offset)
    if limit is not None:
        statement = statement.limit(limit)

    products = list(session.scalars(statement).unique())
    return products, total


def get_product(session: Session, organization_id: UUID, product_id: UUID) -> Product | None:
    return session.scalar(
        select(Product)
        .options(joinedload(Product.category), joinedload(Product.supplier))
        .where(Product.id == product_id, Product.organization_id == organization_id)
        .execution_options(populate_existing=True)
    )


def product_to_response(product: Product) -> ProductResponse:
    total_value = (Decimal(product.quantity) * product.cost_price).quantize(Decimal("0.01"))
    supplier = (
        SupplierRef(id=product.supplier.id, company_name=product.supplier.company_name)
        if product.supplier is not None
        else None
    )
    return ProductResponse(
        id=product.id,
        name=product.name,
        sku=product.sku,
        barcode=product.barcode,
        description=product.description,
        category=CategoryRef(
            id=product.category.id,
            name=product.category.name,
            color=product.category.color,
        ),
        supplier=supplier,
        quantity=product.quantity,
        min_stock=product.min_stock,
        cost_price=product.cost_price,
        selling_price=product.selling_price,
        total_value=total_value,
        status=product_status(product),
        archived_at=product.archived_at,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )
