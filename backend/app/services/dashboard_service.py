from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.dates import local_day_start_utc, today_in_timezone
from app.repositories import dashboard_queries, product_queries, stock_queries
from app.repositories.product_queries import ProductFilters
from app.repositories.stock_queries import MovementFilters
from app.schemas.dashboard import (
    DashboardCharts,
    DashboardKpis,
    DashboardResponse,
    MovementOverviewPoint,
    StockInOutPoint,
)


def get_dashboard(
    session: Session,
    organization_id: UUID,
    tz_name: str,
    days: int,
) -> DashboardResponse:
    today = today_in_timezone(tz_name)
    start_day = today - timedelta(days=days - 1)
    start_utc = local_day_start_utc(tz_name, start_day)
    end_utc = local_day_start_utc(tz_name, today + timedelta(days=1))

    daily_stats = dashboard_queries.daily_movement_stats(
        session,
        organization_id,
        tz_name,
        start_utc,
        end_utc,
    )

    movement_overview: list[MovementOverviewPoint] = []
    stock_in_vs_out: list[StockInOutPoint] = []
    current_day: date = start_day
    while current_day <= today:
        day_stats = daily_stats.get(current_day, {})
        in_count, in_quantity = day_stats.get("in", (0, 0))
        out_count, out_quantity = day_stats.get("out", (0, 0))
        adjustment_count, _ = day_stats.get("adjustment", (0, 0))
        movement_overview.append(
            MovementOverviewPoint(
                date=current_day,
                in_count=in_count,
                out_count=out_count,
                adjustment_count=adjustment_count,
            )
        )
        stock_in_vs_out.append(
            StockInOutPoint(
                date=current_day,
                in_quantity=in_quantity,
                out_quantity=out_quantity,
            )
        )
        current_day += timedelta(days=1)

    kpi_row = dashboard_queries.get_kpi_row(session, organization_id)
    category_points = dashboard_queries.category_inventory(session, organization_id)
    products_by_category = sorted(
        category_points,
        key=lambda point: (-point.product_count, point.category_name),
    )

    recent_movements, _ = stock_queries.list_movements(
        session,
        MovementFilters(organization_id=organization_id, timezone=tz_name),
        limit=8,
    )
    low_stock_products, _ = product_queries.list_products(
        session,
        ProductFilters(organization_id=organization_id, alerts_only=True),
        sort_by="status",
        sort_order="asc",
        limit=5,
    )
    recently_added_products, _ = product_queries.list_products(
        session,
        ProductFilters(organization_id=organization_id),
        sort_by="created_at",
        sort_order="desc",
        limit=5,
    )

    return DashboardResponse(
        kpis=DashboardKpis(
            total_products=kpi_row.total_products,
            total_stock_value=kpi_row.total_stock_value,
            low_stock_items=kpi_row.low_stock_items,
            out_of_stock=kpi_row.out_of_stock,
            total_categories=dashboard_queries.count_categories(session, organization_id),
        ),
        charts=DashboardCharts(
            movement_overview=movement_overview,
            stock_in_vs_out=stock_in_vs_out,
            inventory_value_by_category=category_points,
            products_by_category=products_by_category,
        ),
        recent_transactions=[
            stock_queries.movement_to_response(movement) for movement in recent_movements
        ],
        low_stock_products=[
            product_queries.product_to_response(product) for product in low_stock_products
        ],
        recently_added_products=[
            product_queries.product_to_response(product) for product in recently_added_products
        ],
    )
