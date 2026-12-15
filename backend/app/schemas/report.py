from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.models.enums import ProductStatus
from app.schemas.stock_movement import StockMovementResponse

ReportInterval = Literal["day", "week", "month"]
InventoryReportSortField = Literal[
    "name",
    "quantity",
    "cost_value",
    "retail_value",
    "status",
]


class InventoryReportSummary(BaseModel):
    total_products: int
    total_units: int
    total_cost_value: Decimal
    total_retail_value: Decimal
    potential_margin: Decimal
    low_stock_items: int
    out_of_stock_items: int
    category_count: int


class ReportCategoryValue(BaseModel):
    category_id: UUID
    category_name: str
    color: str
    product_count: int
    total_units: int
    cost_value: Decimal
    retail_value: Decimal


class ReportProductValue(BaseModel):
    product_id: UUID
    name: str
    sku: str
    barcode: str | None
    category_id: UUID
    category_name: str
    category_color: str
    quantity: int
    min_stock: int
    cost_price: Decimal
    selling_price: Decimal
    cost_value: Decimal
    retail_value: Decimal
    status: ProductStatus
    archived_at: datetime | None


class InventoryReportResponse(BaseModel):
    summary: InventoryReportSummary
    by_category: list[ReportCategoryValue]
    most_stocked: list[ReportProductValue]
    lowest_stocked: list[ReportProductValue]
    items: list[ReportProductValue]
    total: int
    page: int
    page_size: int
    pages: int


class StockFlowSummary(BaseModel):
    total_in_quantity: int
    total_out_quantity: int
    total_adjustment_delta: int
    net_quantity: int
    in_movements: int
    out_movements: int
    adjustment_movements: int
    total_movements: int


class StockFlowPoint(BaseModel):
    period: date
    stock_in: int
    stock_out: int
    adjustment_delta: int
    net: int
    in_movements: int
    out_movements: int
    adjustment_movements: int


class StockFlowCategoryRow(BaseModel):
    category_id: UUID
    category_name: str
    color: str
    stock_in: int
    stock_out: int
    adjustment_delta: int
    net: int


class StockFlowReportResponse(BaseModel):
    date_from: date
    date_to: date
    interval: ReportInterval
    summary: StockFlowSummary
    series: list[StockFlowPoint]
    by_category: list[StockFlowCategoryRow]


class MovementReportSummary(BaseModel):
    total_movements: int
    total_in_quantity: int
    total_out_quantity: int
    total_adjustment_delta: int
    net_quantity: int


class MovementReportResponse(BaseModel):
    summary: MovementReportSummary
    items: list[StockMovementResponse]
    total: int
    page: int
    page_size: int
    pages: int
