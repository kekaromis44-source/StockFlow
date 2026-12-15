from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import MovementType
from app.schemas.product import SupplierRef

MovementSortField = Literal["created_at"]

MAX_MOVEMENT_QUANTITY = 1_000_000_000


def _strip_required(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Must not be blank")
    return cleaned


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class _MovementRequestBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: UUID
    reason: str = Field(min_length=1, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str) -> str:
        return _strip_required(value)

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class StockInRequest(_MovementRequestBase):
    movement_type: Literal["in"]
    quantity: int = Field(gt=0, le=MAX_MOVEMENT_QUANTITY)


class StockOutRequest(_MovementRequestBase):
    movement_type: Literal["out"]
    quantity: int = Field(gt=0, le=MAX_MOVEMENT_QUANTITY)


class AdjustmentRequest(_MovementRequestBase):
    movement_type: Literal["adjustment"]
    new_quantity: int = Field(ge=0, le=MAX_MOVEMENT_QUANTITY)


StockMovementCreateRequest = Annotated[
    StockInRequest | StockOutRequest | AdjustmentRequest,
    Field(discriminator="movement_type"),
]


class StockMovementProductRef(BaseModel):
    id: UUID
    name: str
    sku: str


class StockMovementUserRef(BaseModel):
    id: UUID
    full_name: str


class StockMovementResponse(BaseModel):
    id: UUID
    product: StockMovementProductRef
    movement_type: MovementType
    quantity: int
    previous_quantity: int
    new_quantity: int
    reason: str
    notes: str | None
    supplier: SupplierRef | None
    created_by: StockMovementUserRef
    created_at: datetime
