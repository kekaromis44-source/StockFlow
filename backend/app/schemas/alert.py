from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

AlertSortField = Literal["status", "quantity", "name", "updated_at"]


class AlertSummary(BaseModel):
    low_stock: int
    out_of_stock: int
    total: int
