from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.models import Category, Product, StockMovement
from app.schemas.dashboard import CategoryInventoryPoint


@dataclass(frozen=True, slots=True)
class KpiRow:
    total_products: int
    total_stock_value: Decimal
    low_stock_items: int
    out_of_stock: int


def get_kpi_row(session: Session, organization_id: UUID) -> KpiRow:
    active = (Product.organization_id == organization_id, Product.archived_at.is_(None))
    row = session.execute(
        select(
            func.count(Product.id).label("total_products"),
            func.coalesce(func.sum(Product.quantity * Product.cost_price), 0).label(
                "total_stock_value"
            ),
            func.count(Product.id)
            .filter(and_(Product.quantity > 0, Product.quantity <= Product.min_stock))
            .label("low_stock_items"),
            func.count(Product.id).filter(Product.quantity == 0).label("out_of_stock"),
        ).where(*active)
    ).one()

    value = row.total_stock_value or Decimal("0")
    return KpiRow(
        total_products=int(row.total_products or 0),
        total_stock_value=Decimal(value).quantize(Decimal("0.01")),
        low_stock_items=int(row.low_stock_items or 0),
        out_of_stock=int(row.out_of_stock or 0),
    )


def count_categories(session: Session, organization_id: UUID) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(Category)
            .where(Category.organization_id == organization_id)
        )
        or 0
    )


def category_inventory(
    session: Session,
    organization_id: UUID,
) -> list[CategoryInventoryPoint]:
    stock_value = func.coalesce(func.sum(Product.quantity * Product.cost_price), 0)
    statement = (
        select(
            Category.id,
            Category.name,
            Category.color,
            func.count(Product.id),
            stock_value,
        )
        .outerjoin(
            Product,
            and_(
                Product.category_id == Category.id,
                Product.organization_id == organization_id,
                Product.archived_at.is_(None),
            ),
        )
        .where(Category.organization_id == organization_id)
        .group_by(Category.id, Category.name, Category.color)
        .order_by(stock_value.desc(), Category.name.asc())
    )
    rows = session.execute(statement).all()
    return [
        CategoryInventoryPoint(
            category_id=row[0],
            category_name=row[1],
            color=row[2],
            product_count=int(row[3] or 0),
            stock_value=Decimal(row[4] or 0).quantize(Decimal("0.01")),
        )
        for row in rows
    ]


def daily_movement_stats(
    session: Session,
    organization_id: UUID,
    tz_name: str,
    start_utc: datetime,
    end_utc: datetime,
) -> dict[date, dict[str, tuple[int, int]]]:
    local_day = func.date(func.timezone(tz_name, StockMovement.created_at)).label("day")
    statement = (
        select(
            local_day,
            StockMovement.movement_type,
            func.count(StockMovement.id),
            func.coalesce(func.sum(StockMovement.quantity), 0),
        )
        .where(
            StockMovement.organization_id == organization_id,
            StockMovement.created_at >= start_utc,
            StockMovement.created_at < end_utc,
        )
        .group_by(local_day, StockMovement.movement_type)
    )
    stats: dict[date, dict[str, tuple[int, int]]] = {}
    for day, movement_type, count, quantity in session.execute(statement).all():
        stats.setdefault(day, {})[movement_type] = (int(count or 0), int(quantity or 0))
    return stats
