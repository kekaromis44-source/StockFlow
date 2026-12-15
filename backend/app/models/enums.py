from __future__ import annotations

from enum import StrEnum


class Role(StrEnum):
    ADMIN = "admin"
    MANAGER = "manager"
    VIEWER = "viewer"


class MovementType(StrEnum):
    IN = "in"
    OUT = "out"
    ADJUSTMENT = "adjustment"


class ProductStatus(StrEnum):
    IN_STOCK = "in_stock"
    LOW_STOCK = "low_stock"
    OUT_OF_STOCK = "out_of_stock"


ROLE_VALUES: tuple[str, ...] = tuple(role.value for role in Role)
MOVEMENT_TYPE_VALUES: tuple[str, ...] = tuple(movement.value for movement in MovementType)

ROLE_SQL = ", ".join(f"'{value}'" for value in ROLE_VALUES)
MOVEMENT_TYPE_SQL = ", ".join(f"'{value}'" for value in MOVEMENT_TYPE_VALUES)
