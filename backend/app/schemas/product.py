from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import ProductStatus

ProductSortField = Literal[
    "name",
    "sku",
    "quantity",
    "min_stock",
    "cost_price",
    "selling_price",
    "total_value",
    "status",
    "created_at",
    "updated_at",
]

MAX_QUANTITY_INPUT = 1_000_000_000


def _strip_required(value: str, *, field_name: str = "Value") -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank")
    return cleaned


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class CategoryRef(BaseModel):
    id: UUID
    name: str
    color: str


class SupplierRef(BaseModel):
    id: UUID
    company_name: str


class ProductResponse(BaseModel):
    id: UUID
    name: str
    sku: str
    barcode: str | None
    description: str | None
    category: CategoryRef
    supplier: SupplierRef | None
    quantity: int
    min_stock: int
    cost_price: Decimal
    selling_price: Decimal
    total_value: Decimal
    status: ProductStatus
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ProductCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    sku: str = Field(min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    description: str | None = Field(default=None, max_length=5000)
    category_id: UUID
    supplier_id: UUID | None = None
    initial_quantity: int = Field(default=0, ge=0, le=MAX_QUANTITY_INPUT)
    min_stock: int = Field(default=0, ge=0, le=MAX_QUANTITY_INPUT)
    cost_price: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        return _strip_required(value, field_name="Name")

    @field_validator("sku")
    @classmethod
    def strip_sku(cls, value: str) -> str:
        return _strip_required(value, field_name="SKU")

    @field_validator("barcode", "description")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class ProductUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    sku: str | None = Field(default=None, min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    description: str | None = Field(default=None, max_length=5000)
    category_id: UUID | None = None
    supplier_id: UUID | None = None
    min_stock: int | None = Field(default=None, ge=0, le=MAX_QUANTITY_INPUT)
    cost_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    selling_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, field_name="Name")

    @field_validator("sku")
    @classmethod
    def strip_sku(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, field_name="SKU")

    @field_validator("barcode", "description")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> ProductUpdateRequest:
        for field in (
            "name",
            "sku",
            "category_id",
            "min_stock",
            "cost_price",
            "selling_price",
        ):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class ProductArchiveResponse(BaseModel):
    archived: bool
    archived_at: datetime


class CsvImportError(BaseModel):
    row: int
    field: str
    message: str


class CsvImportPreviewRow(BaseModel):
    row: int
    name: str
    sku: str
    barcode: str | None
    category: str
    supplier: str | None
    quantity: int
    min_stock: int
    cost_price: Decimal
    selling_price: Decimal
    description: str | None


class CsvImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid_rows: int
    invalid_rows: int
    created: int
    errors: list[CsvImportError]
    preview: list[CsvImportPreviewRow]
