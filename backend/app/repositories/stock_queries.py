from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.dates import local_date_range_to_utc
from app.core.errors import BadRequestError
from app.core.validators import escape_like
from app.models import MovementType, Product, StockMovement
from app.schemas.common import SortOrder
from app.schemas.product import SupplierRef
from app.schemas.stock_movement import (
    MovementSortField,
    StockMovementProductRef,
    StockMovementResponse,
    StockMovementUserRef,
)


@dataclass(frozen=True, slots=True)
class MovementFilters:
    organization_id: UUID
    product_id: UUID | None = None
    movement_type: MovementType | None = None
    category_id: UUID | None = None
    supplier_id: UUID | None = None
    created_by_id: UUID | None = None
    date_from: date | None = None
    date_to: date | None = None
    timezone: str = "UTC"
    q: str | None = None


@dataclass(frozen=True, slots=True)
class MovementTotals:
    total_movements: int
    total_in_quantity: int
    total_out_quantity: int
    total_adjustment_delta: int
    net_quantity: int


def _conditions(filters: MovementFilters) -> list:
    conditions = [
        StockMovement.organization_id == filters.organization_id,
        Product.organization_id == filters.organization_id,
    ]

    if filters.product_id is not None:
        conditions.append(StockMovement.product_id == filters.product_id)
    if filters.movement_type is not None:
        conditions.append(StockMovement.movement_type == filters.movement_type.value)
    if filters.category_id is not None:
        conditions.append(Product.category_id == filters.category_id)
    if filters.supplier_id is not None:
        conditions.append(StockMovement.supplier_id == filters.supplier_id)
    if filters.created_by_id is not None:
        conditions.append(StockMovement.created_by_id == filters.created_by_id)

    if (
        filters.date_from is not None
        and filters.date_to is not None
        and filters.date_from > filters.date_to
    ):
        raise BadRequestError(
            "invalid_date_range",
            "date_from must be earlier than or equal to date_to",
        )
    start_utc, end_utc = local_date_range_to_utc(
        filters.timezone,
        filters.date_from,
        filters.date_to,
    )
    if start_utc is not None:
        conditions.append(StockMovement.created_at >= start_utc)
    if end_utc is not None:
        conditions.append(StockMovement.created_at < end_utc)

    if filters.q and filters.q.strip():
        pattern = f"%{escape_like(filters.q.strip())}%"
        conditions.append(
            or_(
                Product.name.ilike(pattern, escape="\\"),
                Product.sku.ilike(pattern, escape="\\"),
                StockMovement.reason.ilike(pattern, escape="\\"),
                StockMovement.notes.ilike(pattern, escape="\\"),
            )
        )
    return conditions


def _movement_load_options() -> tuple[Any, ...]:
    return (
        joinedload(StockMovement.product).joinedload(Product.category),
        joinedload(StockMovement.supplier),
        joinedload(StockMovement.created_by),
    )


def list_movements(
    session: Session,
    filters: MovementFilters,
    *,
    sort_by: MovementSortField = "created_at",
    sort_order: SortOrder = "desc",
    offset: int | None = None,
    limit: int | None = None,
) -> tuple[list[StockMovement], int]:
    del sort_by  # Only created_at is supported; kept for a consistent API.
    conditions = _conditions(filters)
    total = (
        session.scalar(
            select(func.count())
            .select_from(StockMovement)
            .join(Product, Product.id == StockMovement.product_id)
            .where(*conditions)
        )
        or 0
    )

    ordered = (
        StockMovement.created_at.desc() if sort_order == "desc" else StockMovement.created_at.asc()
    )
    statement = (
        select(StockMovement)
        .join(Product, Product.id == StockMovement.product_id)
        .options(*_movement_load_options())
        .where(*conditions)
        .order_by(ordered, StockMovement.id.asc())
    )
    if offset is not None:
        statement = statement.offset(offset)
    if limit is not None:
        statement = statement.limit(limit)

    movements = list(session.scalars(statement).unique())
    return movements, total


def movement_totals(session: Session, filters: MovementFilters) -> MovementTotals:
    conditions = _conditions(filters)
    row = session.execute(
        select(
            func.count(StockMovement.id),
            func.coalesce(
                func.sum(
                    case(
                        (StockMovement.movement_type == "in", StockMovement.quantity),
                        else_=0,
                    )
                ),
                0,
            ),
            func.coalesce(
                func.sum(
                    case(
                        (StockMovement.movement_type == "out", StockMovement.quantity),
                        else_=0,
                    )
                ),
                0,
            ),
            func.coalesce(
                func.sum(
                    case(
                        (
                            StockMovement.movement_type == "adjustment",
                            StockMovement.new_quantity - StockMovement.previous_quantity,
                        ),
                        else_=0,
                    )
                ),
                0,
            ),
        )
        .join(Product, Product.id == StockMovement.product_id)
        .where(*conditions)
    ).one()

    total_in = int(row[1] or 0)
    total_out = int(row[2] or 0)
    adjustment_delta = int(row[3] or 0)
    return MovementTotals(
        total_movements=int(row[0] or 0),
        total_in_quantity=total_in,
        total_out_quantity=total_out,
        total_adjustment_delta=adjustment_delta,
        net_quantity=total_in - total_out + adjustment_delta,
    )


def get_movement(
    session: Session,
    organization_id: UUID,
    movement_id: UUID,
) -> StockMovement | None:
    return session.scalar(
        select(StockMovement)
        .options(*_movement_load_options())
        .where(
            StockMovement.id == movement_id,
            StockMovement.organization_id == organization_id,
        )
    )


def movement_to_response(movement: StockMovement) -> StockMovementResponse:
    supplier = (
        SupplierRef(id=movement.supplier.id, company_name=movement.supplier.company_name)
        if movement.supplier is not None
        else None
    )
    return StockMovementResponse(
        id=movement.id,
        product=StockMovementProductRef(
            id=movement.product.id,
            name=movement.product.name,
            sku=movement.product.sku,
        ),
        movement_type=MovementType(movement.movement_type),
        quantity=movement.quantity,
        previous_quantity=movement.previous_quantity,
        new_quantity=movement.new_quantity,
        reason=movement.reason,
        notes=movement.notes,
        supplier=supplier,
        created_by=StockMovementUserRef(
            id=movement.created_by.id,
            full_name=movement.created_by.full_name,
        ),
        created_at=movement.created_at,
    )
