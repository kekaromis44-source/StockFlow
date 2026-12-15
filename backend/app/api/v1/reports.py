from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app.api.deps import CurrentContext, DbSession, PageParamsDep
from app.models.enums import MovementType
from app.schemas.common import SortOrder
from app.schemas.report import (
    InventoryReportResponse,
    InventoryReportSortField,
    MovementReportResponse,
    ReportInterval,
    StockFlowReportResponse,
)
from app.services import report_service

router = APIRouter(prefix="/reports", tags=["reports"])


def _csv_response(content: str, name: str) -> Response:
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    filename = f"{name}-{stamp}.csv"
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/inventory",
    response_model=InventoryReportResponse,
    summary="Inventory valuation with category breakdown and stock extremes",
)
def get_inventory_report(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    q: Annotated[str | None, Query(max_length=100)] = None,
    category_id: UUID | None = None,
    include_archived: bool = False,
    sort_by: InventoryReportSortField = "cost_value",
    sort_order: SortOrder = "desc",
) -> InventoryReportResponse:
    return report_service.get_inventory_report(
        session,
        context.organization.id,
        params,
        q=q,
        category_id=category_id,
        include_archived=include_archived,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get(
    "/inventory/export",
    summary="Export the inventory valuation report as CSV",
    response_class=Response,
)
def export_inventory_report(
    context: CurrentContext,
    session: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    category_id: UUID | None = None,
    include_archived: bool = False,
    sort_by: InventoryReportSortField = "cost_value",
    sort_order: SortOrder = "desc",
) -> Response:
    content = report_service.export_inventory_csv(
        session,
        context.organization.id,
        q=q,
        category_id=category_id,
        include_archived=include_archived,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return _csv_response(content, "inventory-report")


@router.get(
    "/stock-flow",
    response_model=StockFlowReportResponse,
    summary="Stock-in, stock-out, and adjustment totals over time",
)
def get_stock_flow_report(
    context: CurrentContext,
    session: DbSession,
    date_from: date | None = None,
    date_to: date | None = None,
    interval: ReportInterval = "day",
    category_id: UUID | None = None,
    product_id: UUID | None = None,
) -> StockFlowReportResponse:
    return report_service.get_stock_flow_report(
        session,
        context.organization.id,
        context.organization.timezone,
        date_from=date_from,
        date_to=date_to,
        interval=interval,
        category_id=category_id,
        product_id=product_id,
    )


@router.get(
    "/stock-flow/export",
    summary="Export the stock flow report as CSV",
    response_class=Response,
)
def export_stock_flow_report(
    context: CurrentContext,
    session: DbSession,
    date_from: date | None = None,
    date_to: date | None = None,
    interval: ReportInterval = "day",
    category_id: UUID | None = None,
    product_id: UUID | None = None,
) -> Response:
    content = report_service.export_stock_flow_csv(
        session,
        context.organization.id,
        context.organization.timezone,
        date_from=date_from,
        date_to=date_to,
        interval=interval,
        category_id=category_id,
        product_id=product_id,
    )
    return _csv_response(content, "stock-flow-report")


@router.get(
    "/movements",
    response_model=MovementReportResponse,
    summary="Movement history report with filtered totals",
)
def get_movements_report(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    product_id: UUID | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort_order: SortOrder = "desc",
) -> MovementReportResponse:
    return report_service.get_movements_report(
        session,
        context.organization.id,
        context.organization.timezone,
        params,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
        sort_order=sort_order,
    )


@router.get(
    "/movements/export",
    summary="Export the movement history report as CSV",
    response_class=Response,
)
def export_movements_report(
    context: CurrentContext,
    session: DbSession,
    product_id: UUID | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort_order: SortOrder = "desc",
) -> Response:
    content = report_service.export_movements_csv(
        session,
        context.organization.id,
        context.organization.timezone,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
        sort_order=sort_order,
    )
    return _csv_response(content, "movement-history-report")
