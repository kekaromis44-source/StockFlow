from __future__ import annotations

from uuid import UUID

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.core.pagination import PageParams
from app.models import Product, ProductStatus
from app.repositories import product_queries
from app.repositories.product_queries import ProductFilters
from app.schemas.alert import AlertSortField, AlertSummary
from app.schemas.common import SortOrder
from app.schemas.product import ProductResponse


def get_alert_summary(session: Session, organization_id: UUID) -> AlertSummary:
    row = session.execute(
        select(
            func.count(Product.id)
            .filter(and_(Product.quantity > 0, Product.quantity <= Product.min_stock))
            .label("low_stock"),
            func.count(Product.id).filter(Product.quantity == 0).label("out_of_stock"),
        ).where(
            Product.organization_id == organization_id,
            Product.archived_at.is_(None),
        )
    ).one()
    low_stock = int(row.low_stock or 0)
    out_of_stock = int(row.out_of_stock or 0)
    return AlertSummary(
        low_stock=low_stock,
        out_of_stock=out_of_stock,
        total=low_stock + out_of_stock,
    )


def list_alerts(
    session: Session,
    organization_id: UUID,
    params: PageParams,
    *,
    status: ProductStatus | None = None,
    category_id: UUID | None = None,
    q: str | None = None,
    sort_by: AlertSortField = "status",
    sort_order: SortOrder = "asc",
) -> tuple[list[ProductResponse], int]:
    filters = ProductFilters(
        organization_id=organization_id,
        q=q,
        category_id=category_id,
        status=status,
        include_archived=False,
        alerts_only=True,
    )
    products, total = product_queries.list_products(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
        offset=params.offset,
        limit=params.page_size,
    )
    return [product_queries.product_to_response(product) for product in products], total
