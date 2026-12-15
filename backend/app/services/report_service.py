from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.dates import local_day_start_utc, today_in_timezone
from app.core.errors import BadRequestError
from app.core.pagination import PageParams, build_page
from app.models import MovementType, ProductStatus
from app.repositories import report_queries, stock_queries
from app.repositories.report_queries import InventoryReportFilters, StockFlowFilters
from app.repositories.stock_queries import MovementFilters
from app.schemas.common import SortOrder
from app.schemas.report import (
    InventoryReportResponse,
    InventoryReportSortField,
    InventoryReportSummary,
    MovementReportResponse,
    MovementReportSummary,
    ReportInterval,
    StockFlowReportResponse,
)
from app.services import csv_service

DEFAULT_RANGE_DAYS = 30
MAX_RANGE_DAYS = 731
MAX_DAILY_POINTS = 366

_STATUS_LABELS = {
    ProductStatus.IN_STOCK: "In Stock",
    ProductStatus.LOW_STOCK: "Low Stock",
    ProductStatus.OUT_OF_STOCK: "Out of Stock",
}

_MOVEMENT_LABELS = {
    MovementType.IN: "Stock In",
    MovementType.OUT: "Stock Out",
    MovementType.ADJUSTMENT: "Adjustment",
}


def _resolve_date_range(
    timezone: str,
    date_from: date | None,
    date_to: date | None,
) -> tuple[date, date]:
    end = date_to or today_in_timezone(timezone)
    start = date_from or (end - timedelta(days=DEFAULT_RANGE_DAYS - 1))
    if start > end:
        raise BadRequestError(
            "invalid_date_range",
            "date_from must be earlier than or equal to date_to",
        )
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise BadRequestError(
            "range_too_large",
            "The selected date range is too large",
            {"max_days": MAX_RANGE_DAYS},
        )
    return start, end


def get_inventory_report(
    session: Session,
    organization_id: UUID,
    params: PageParams,
    *,
    q: str | None = None,
    category_id: UUID | None = None,
    include_archived: bool = False,
    sort_by: InventoryReportSortField = "cost_value",
    sort_order: SortOrder = "desc",
) -> InventoryReportResponse:
    filters = InventoryReportFilters(
        organization_id=organization_id,
        q=q,
        category_id=category_id,
        include_archived=include_archived,
    )
    totals = report_queries.inventory_totals(session, filters)
    by_category = report_queries.category_values(session, filters)
    _, total, items = report_queries.list_inventory_products(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
        offset=params.offset,
        limit=params.page_size,
    )
    most_stocked = report_queries.stocked_products(
        session,
        filters,
        limit=5,
        ascending=False,
    )
    lowest_stocked = report_queries.stocked_products(
        session,
        filters,
        limit=5,
        ascending=True,
    )
    pages = (total + params.page_size - 1) // params.page_size if total else 0
    margin = (totals.total_retail_value - totals.total_cost_value).quantize(
        Decimal("0.01")
    )

    return InventoryReportResponse(
        summary=InventoryReportSummary(
            total_products=totals.total_products,
            total_units=totals.total_units,
            total_cost_value=totals.total_cost_value,
            total_retail_value=totals.total_retail_value,
            potential_margin=margin,
            low_stock_items=totals.low_stock_items,
            out_of_stock_items=totals.out_of_stock_items,
            category_count=totals.category_count,
        ),
        by_category=by_category,
        most_stocked=most_stocked,
        lowest_stocked=lowest_stocked,
        items=items,
        total=total,
        page=params.page,
        page_size=params.page_size,
        pages=pages,
    )


def export_inventory_csv(
    session: Session,
    organization_id: UUID,
    *,
    q: str | None = None,
    category_id: UUID | None = None,
    include_archived: bool = False,
    sort_by: InventoryReportSortField = "cost_value",
    sort_order: SortOrder = "desc",
) -> str:
    filters = InventoryReportFilters(
        organization_id=organization_id,
        q=q,
        category_id=category_id,
        include_archived=include_archived,
    )
    _, _, items = report_queries.list_inventory_products(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    rows = [
        [
            csv_service.csv_text(item.name),
            csv_service.csv_text(item.sku),
            csv_service.csv_text(item.barcode or ""),
            csv_service.csv_text(item.category_name),
            str(item.quantity),
            str(item.min_stock),
            csv_service.format_decimal(item.cost_price),
            csv_service.format_decimal(item.selling_price),
            csv_service.format_decimal(item.cost_value),
            csv_service.format_decimal(item.retail_value),
            _STATUS_LABELS[item.status],
            item.archived_at.isoformat() if item.archived_at else "",
        ]
        for item in items
    ]
    return csv_service.build_csv(
        [
            "name",
            "sku",
            "barcode",
            "category",
            "quantity",
            "min_stock",
            "cost_price",
            "selling_price",
            "cost_value",
            "retail_value",
            "status",
            "archived_at",
        ],
        rows,
    )


def get_stock_flow_report(
    session: Session,
    organization_id: UUID,
    timezone: str,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    interval: ReportInterval = "day",
    category_id: UUID | None = None,
    product_id: UUID | None = None,
) -> StockFlowReportResponse:
    start, end = _resolve_date_range(timezone, date_from, date_to)
    if interval == "day" and (end - start).days + 1 > MAX_DAILY_POINTS:
        raise BadRequestError(
            "range_too_large",
            "Daily intervals support at most 366 days; use weekly or monthly grouping",
            {"max_days": MAX_DAILY_POINTS},
        )

    filters = StockFlowFilters(
        organization_id=organization_id,
        timezone=timezone,
        start_utc=local_day_start_utc(timezone, start),
        end_utc=local_day_start_utc(timezone, end + timedelta(days=1)),
        interval=interval,
        category_id=category_id,
        product_id=product_id,
    )
    data = report_queries.stock_flow_series(
        session,
        filters,
        date_from=start,
        date_to=end,
    )
    return StockFlowReportResponse(
        date_from=start,
        date_to=end,
        interval=interval,
        summary=data.summary,
        series=data.series,
        by_category=report_queries.stock_flow_by_category(session, filters),
    )


def export_stock_flow_csv(
    session: Session,
    organization_id: UUID,
    timezone: str,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    interval: ReportInterval = "day",
    category_id: UUID | None = None,
    product_id: UUID | None = None,
) -> str:
    report = get_stock_flow_report(
        session,
        organization_id,
        timezone,
        date_from=date_from,
        date_to=date_to,
        interval=interval,
        category_id=category_id,
        product_id=product_id,
    )
    rows = [
        [
            point.period.isoformat(),
            str(point.stock_in),
            str(point.stock_out),
            str(point.adjustment_delta),
            str(point.net),
            str(point.in_movements),
            str(point.out_movements),
            str(point.adjustment_movements),
        ]
        for point in report.series
    ]
    return csv_service.build_csv(
        [
            "period",
            "stock_in_quantity",
            "stock_out_quantity",
            "adjustment_delta",
            "net_quantity",
            "in_movements",
            "out_movements",
            "adjustment_movements",
        ],
        rows,
    )


def _movement_filters(
    organization_id: UUID,
    timezone: str,
    *,
    product_id: UUID | None,
    movement_type: MovementType | None,
    category_id: UUID | None,
    date_from: date | None,
    date_to: date | None,
    q: str | None,
) -> MovementFilters:
    return MovementFilters(
        organization_id=organization_id,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        date_from=date_from,
        date_to=date_to,
        timezone=timezone,
        q=q,
    )


def get_movements_report(
    session: Session,
    organization_id: UUID,
    timezone: str,
    params: PageParams,
    *,
    product_id: UUID | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: str | None = None,
    sort_order: SortOrder = "desc",
) -> MovementReportResponse:
    filters = _movement_filters(
        organization_id,
        timezone,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )
    totals = stock_queries.movement_totals(session, filters)
    movements, total = stock_queries.list_movements(
        session,
        filters,
        sort_order=sort_order,
        offset=params.offset,
        limit=params.page_size,
    )
    page = build_page(
        [stock_queries.movement_to_response(movement) for movement in movements],
        total,
        params,
    )
    return MovementReportResponse(
        summary=MovementReportSummary(
            total_movements=totals.total_movements,
            total_in_quantity=totals.total_in_quantity,
            total_out_quantity=totals.total_out_quantity,
            total_adjustment_delta=totals.total_adjustment_delta,
            net_quantity=totals.net_quantity,
        ),
        items=page.items,
        total=page.total,
        page=page.page,
        page_size=page.page_size,
        pages=page.pages,
    )


def export_movements_csv(
    session: Session,
    organization_id: UUID,
    timezone: str,
    *,
    product_id: UUID | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: str | None = None,
    sort_order: SortOrder = "desc",
) -> str:
    filters = _movement_filters(
        organization_id,
        timezone,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )
    movements, _ = stock_queries.list_movements(
        session,
        filters,
        sort_order=sort_order,
    )
    rows = [
        [
            movement.created_at.isoformat(),
            csv_service.csv_text(movement.product.name),
            csv_service.csv_text(movement.product.sku),
            csv_service.csv_text(movement.product.category.name),
            _MOVEMENT_LABELS[MovementType(movement.movement_type)],
            str(movement.quantity),
            str(movement.previous_quantity),
            str(movement.new_quantity),
            str(movement.new_quantity - movement.previous_quantity),
            csv_service.csv_text(movement.reason),
            csv_service.csv_text(movement.notes or ""),
            csv_service.csv_text(
                movement.supplier.company_name if movement.supplier else ""
            ),
            csv_service.csv_text(movement.created_by.full_name),
        ]
        for movement in movements
    ]
    return csv_service.build_csv(
        [
            "created_at_utc",
            "product",
            "sku",
            "category",
            "movement_type",
            "quantity",
            "previous_quantity",
            "new_quantity",
            "delta",
            "reason",
            "notes",
            "supplier",
            "recorded_by",
        ],
        rows,
    )
