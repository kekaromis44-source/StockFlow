from __future__ import annotations

import re
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CategorySortField = Literal["name", "product_count", "total_stock_value", "created_at"]

_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _validate_color(value: str) -> str:
    cleaned = value.strip()
    if not _COLOR_RE.fullmatch(cleaned):
        raise ValueError("Color must be a hex value like #8B5CF6")
    return cleaned


class CategoryCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    color: str = Field(default="#8B5CF6", min_length=7, max_length=7)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Must not be blank")
        return cleaned

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str) -> str:
        return _validate_color(value)


class CategoryUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)
    color: str | None = Field(default=None, min_length=7, max_length=7)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Must not be blank")
        return cleaned

    @field_validator("color")
    @classmethod
    def validate_color(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_color(value)

    @model_validator(mode="after")
    def reject_explicit_nulls(self) -> CategoryUpdateRequest:
        for field in ("name", "color"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class CategoryResponse(BaseModel):
    id: UUID
    name: str
    color: str
    product_count: int
    total_stock_value: Decimal
    created_at: datetime
    updated_at: datetime
