from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel

from app.schemas.product import ProductResponse
from app.schemas.stock_movement import StockMovementResponse


class MovementOverviewPoint(BaseModel):
    date: date
    in_count: int
    out_count: int
    adjustment_count: int


class StockInOutPoint(BaseModel):
    date: date
    in_quantity: int
    out_quantity: int


class CategoryInventoryPoint(BaseModel):
    category_id: UUID
    category_name: str
    color: str
    product_count: int
    stock_value: Decimal


class DashboardKpis(BaseModel):
    total_products: int
    total_stock_value: Decimal
    low_stock_items: int
    out_of_stock: int
    total_categories: int


class DashboardCharts(BaseModel):
    movement_overview: list[MovementOverviewPoint]
    stock_in_vs_out: list[StockInOutPoint]
    inventory_value_by_category: list[CategoryInventoryPoint]
    products_by_category: list[CategoryInventoryPoint]


class DashboardResponse(BaseModel):
    kpis: DashboardKpis
    charts: DashboardCharts
    recent_transactions: list[StockMovementResponse]
    low_stock_products: list[ProductResponse]
    recently_added_products: list[ProductResponse]
