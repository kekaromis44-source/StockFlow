from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.validators import escape_like
from app.models import Category, Product, StockMovement
from app.repositories.product_queries import product_status
from app.schemas.common import SortOrder
from app.schemas.report import (
    InventoryReportSortField,
    ReportCategoryValue,
    ReportInterval,
    ReportProductValue,
    StockFlowCategoryRow,
    StockFlowPoint,
    StockFlowSummary,
)

MONEY = Decimal("0.01")


def _money(value: Decimal | int | None) -> Decimal:
    return Decimal(value or 0).quantize(MONEY)


@dataclass(frozen=True, slots=True)
class InventoryReportFilters:
    organization_id: UUID
    q: str | None = None
    category_id: UUID | None = None
    include_archived: bool = False


@dataclass(frozen=True, slots=True)
class InventoryTotals:
    total_products: int
    total_units: int
    total_cost_value: Decimal
    total_retail_value: Decimal
    low_stock_items: int
    out_of_stock_items: int
    category_count: int


@dataclass(frozen=True, slots=True)
class StockFlowFilters:
    organization_id: UUID
    timezone: str
    start_utc: datetime
    end_utc: datetime
    interval: ReportInterval
    category_id: UUID | None = None
    product_id: UUID | None = None


@dataclass(frozen=True, slots=True)
class StockFlowData:
    summary: StockFlowSummary
    series: list[StockFlowPoint]


def inventory_conditions(filters: InventoryReportFilters) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [
        Product.organization_id == filters.organization_id
    ]
    if not filters.include_archived:
        conditions.append(Product.archived_at.is_(None))
    if filters.category_id is not None:
        conditions.append(Product.category_id == filters.category_id)
    if filters.q and filters.q.strip():
        pattern = f"%{escape_like(filters.q.strip())}%"
        conditions.append(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.sku.ilike(pattern, escape="\\"),
                Product.barcode.ilike(pattern, escape="\\"),
            )
        )
    return conditions


def inventory_totals(
    session: Session,
    filters: InventoryReportFilters,
) -> InventoryTotals:
    cost_value = func.coalesce(func.sum(Product.quantity * Product.cost_price), 0)
    retail_value = func.coalesce(func.sum(Product.quantity * Product.selling_price), 0)
    row = session.execute(
        select(
            func.count(Product.id),
            func.coalesce(func.sum(Product.quantity), 0),
            cost_value,
            retail_value,
            func.count(Product.id).filter(
                Product.quantity > 0, Product.quantity <= Product.min_stock
            ),
            func.count(Product.id).filter(Product.quantity == 0),
            func.count(func.distinct(Product.category_id)),
        ).where(*inventory_conditions(filters))
    ).one()
    return InventoryTotals(
        total_products=int(row[0] or 0),
        total_units=int(row[1] or 0),
        total_cost_value=_money(row[2]),
        total_retail_value=_money(row[3]),
        low_stock_items=int(row[4] or 0),
        out_of_stock_items=int(row[5] or 0),
        category_count=int(row[6] or 0),
    )


def category_values(
    session: Session,
    filters: InventoryReportFilters,
) -> list[ReportCategoryValue]:
    cost_value = func.coalesce(func.sum(Product.quantity * Product.cost_price), 0)
    retail_value = func.coalesce(func.sum(Product.quantity * Product.selling_price), 0)
    statement = (
        select(
            Category.id,
            Category.name,
            Category.color,
            func.count(Product.id),
            func.coalesce(func.sum(Product.quantity), 0),
            cost_value,
            retail_value,
        )
        .join(Product, Product.category_id == Category.id)
        .where(*inventory_conditions(filters))
        .group_by(Category.id, Category.name, Category.color)
        .order_by(cost_value.desc(), Category.name.asc())
    )
    return [
        ReportCategoryValue(
            category_id=row[0],
            category_name=row[1],
            color=row[2],
            product_count=int(row[3] or 0),
            total_units=int(row[4] or 0),
            cost_value=_money(row[5]),
            retail_value=_money(row[6]),
        )
        for row in session.execute(statement).all()
    ]


def _product_value(product: Product) -> ReportProductValue:
    cost_value = _money(Decimal(product.quantity) * product.cost_price)
    retail_value = _money(Decimal(product.quantity) * product.selling_price)
    return ReportProductValue(
        product_id=product.id,
        name=product.name,
        sku=product.sku,
        barcode=product.barcode,
        category_id=product.category.id,
        category_name=product.category.name,
        category_color=product.category.color,
        quantity=product.quantity,
        min_stock=product.min_stock,
        cost_price=product.cost_price,
        selling_price=product.selling_price,
        cost_value=cost_value,
        retail_value=retail_value,
        status=product_status(product),
        archived_at=product.archived_at,
    )


def _sort_expression(sort_by: InventoryReportSortField) -> Any:
    status_rank = case(
        (Product.quantity == 0, 0),
        (Product.quantity <= Product.min_stock, 1),
        else_=2,
    )
    sort_columns: dict[str, Any] = {
        "name": Product.name,
        "quantity": Product.quantity,
        "cost_value": Product.quantity * Product.cost_price,
        "retail_value": Product.quantity * Product.selling_price,
        "status": status_rank,
    }
    return sort_columns[sort_by]


def list_inventory_products(
    session: Session,
    filters: InventoryReportFilters,
    *,
    sort_by: InventoryReportSortField = "cost_value",
    sort_order: SortOrder = "desc",
    offset: int | None = None,
    limit: int | None = None,
) -> tuple[list[Product], int, list[ReportProductValue]]:
    conditions = inventory_conditions(filters)
    total = (
        session.scalar(select(func.count()).select_from(Product).where(*conditions)) or 0
    )

    sort_expression = _sort_expression(sort_by)
    ordered = sort_expression.desc() if sort_order == "desc" else sort_expression.asc()
    statement = (
        select(Product)
        .options(joinedload(Product.category), joinedload(Product.supplier))
        .where(*conditions)
        .order_by(ordered, Product.name.asc(), Product.id.asc())
    )
    if offset is not None:
        statement = statement.offset(offset)
    if limit is not None:
        statement = statement.limit(limit)

    products = list(session.scalars(statement).unique())
    return products, int(total), [_product_value(product) for product in products]


def stocked_products(
    session: Session,
    filters: InventoryReportFilters,
    *,
    limit: int,
    ascending: bool,
) -> list[ReportProductValue]:
    quantity_order = Product.quantity.asc() if ascending else Product.quantity.desc()
    statement = (
        select(Product)
        .options(joinedload(Product.category))
        .where(*inventory_conditions(filters))
        .order_by(quantity_order, Product.name.asc(), Product.id.asc())
        .limit(limit)
    )
    return [_product_value(product) for product in session.scalars(statement).unique()]


def _stock_flow_conditions(
    filters: StockFlowFilters,
) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [
        StockMovement.organization_id == filters.organization_id,
        Product.organization_id == filters.organization_id,
        StockMovement.created_at >= filters.start_utc,
        StockMovement.created_at < filters.end_utc,
    ]
    if filters.category_id is not None:
        conditions.append(Product.category_id == filters.category_id)
    if filters.product_id is not None:
        conditions.append(StockMovement.product_id == filters.product_id)
    return conditions


def _period_bucket(filters: StockFlowFilters) -> Any:
    local_created = func.timezone(filters.timezone, StockMovement.created_at)
    if filters.interval == "day":
        return func.date(local_created)
    if filters.interval == "week":
        return func.date(func.date_trunc("week", local_created))
    return func.date(func.date_trunc("month", local_created))


def _period_starts(start: date, end: date, interval: ReportInterval) -> list[date]:
    periods: list[date] = []
    if interval == "day":
        cursor = start
        while cursor <= end:
            periods.append(cursor)
            cursor += timedelta(days=1)
    elif interval == "week":
        cursor = start - timedelta(days=start.weekday())
        while cursor <= end:
            periods.append(cursor)
            cursor += timedelta(days=7)
    else:
        cursor = start.replace(day=1)
        while cursor <= end:
            periods.append(cursor)
            cursor = (cursor.replace(day=28) + timedelta(days=4)).replace(day=1)
    return periods


def stock_flow_series(
    session: Session,
    filters: StockFlowFilters,
    *,
    date_from: date,
    date_to: date,
) -> StockFlowData:
    bucket = _period_bucket(filters)
    statement = (
        select(
            bucket.label("period"),
            StockMovement.movement_type,
            func.count(StockMovement.id),
            func.coalesce(func.sum(StockMovement.quantity), 0),
            func.coalesce(
                func.sum(StockMovement.new_quantity - StockMovement.previous_quantity), 0
            ),
        )
        .join(Product, Product.id == StockMovement.product_id)
        .where(*_stock_flow_conditions(filters))
        .group_by(bucket, StockMovement.movement_type)
    )

    grouped: dict[date, dict[str, tuple[int, int, int]]] = {}
    for period, movement_type, count, quantity, delta in session.execute(statement).all():
        grouped.setdefault(period, {})[movement_type] = (
            int(count or 0),
            int(quantity or 0),
            int(delta or 0),
        )

    total_in = 0
    total_out = 0
    total_adjustment = 0
    in_movements = 0
    out_movements = 0
    adjustment_movements = 0
    series: list[StockFlowPoint] = []

    for period in _period_starts(date_from, date_to, filters.interval):
        stats = grouped.get(period, {})
        in_count, in_quantity, _ = stats.get("in", (0, 0, 0))
        out_count, out_quantity, _ = stats.get("out", (0, 0, 0))
        adjustment_count, _, adjustment_delta = stats.get("adjustment", (0, 0, 0))
        net = in_quantity - out_quantity + adjustment_delta

        total_in += in_quantity
        total_out += out_quantity
        total_adjustment += adjustment_delta
        in_movements += in_count
        out_movements += out_count
        adjustment_movements += adjustment_count
        series.append(
            StockFlowPoint(
                period=period,
                stock_in=in_quantity,
                stock_out=out_quantity,
                adjustment_delta=adjustment_delta,
                net=net,
                in_movements=in_count,
                out_movements=out_count,
                adjustment_movements=adjustment_count,
            )
        )

    summary = StockFlowSummary(
        total_in_quantity=total_in,
        total_out_quantity=total_out,
        total_adjustment_delta=total_adjustment,
        net_quantity=total_in - total_out + total_adjustment,
        in_movements=in_movements,
        out_movements=out_movements,
        adjustment_movements=adjustment_movements,
        total_movements=in_movements + out_movements + adjustment_movements,
    )
    return StockFlowData(summary=summary, series=series)


def stock_flow_by_category(
    session: Session,
    filters: StockFlowFilters,
) -> list[StockFlowCategoryRow]:
    stock_in = func.coalesce(
        func.sum(
            case(
                (StockMovement.movement_type == "in", StockMovement.quantity),
                else_=0,
            )
        ),
        0,
    )
    stock_out = func.coalesce(
        func.sum(
            case(
                (StockMovement.movement_type == "out", StockMovement.quantity),
                else_=0,
            )
        ),
        0,
    )
    adjustment_delta = func.coalesce(
        func.sum(
            case(
                (
                    StockMovement.movement_type == "adjustment",
                    StockMovement.new_quantity - StockMovement.previous_quantity,
                ),
                else_=0,
            )
        ),
        0,
    )
    statement = (
        select(
            Category.id,
            Category.name,
            Category.color,
            stock_in,
            stock_out,
            adjustment_delta,
        )
        .join(Product, Product.id == StockMovement.product_id)
        .join(Category, Category.id == Product.category_id)
        .where(*_stock_flow_conditions(filters))
        .group_by(Category.id, Category.name, Category.color)
        .order_by(Category.name.asc())
    )

    rows: list[StockFlowCategoryRow] = []
    for category_id, name, color, in_quantity, out_quantity, adjustment in session.execute(
        statement
    ).all():
        in_value = int(in_quantity or 0)
        out_value = int(out_quantity or 0)
        adjustment_value = int(adjustment or 0)
        rows.append(
            StockFlowCategoryRow(
                category_id=category_id,
                category_name=name,
                color=color,
                stock_in=in_value,
                stock_out=out_value,
                adjustment_delta=adjustment_value,
                net=in_value - out_value + adjustment_value,
            )
        )
    return rows
