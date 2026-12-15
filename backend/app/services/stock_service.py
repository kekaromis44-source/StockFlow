from __future__ import annotations

import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.models import MovementType, Product, StockMovement
from app.repositories import stock_queries
from app.repositories.stock_queries import MovementFilters
from app.schemas.common import SortOrder
from app.schemas.stock_movement import (
    AdjustmentRequest,
    MovementSortField,
    StockInRequest,
    StockMovementResponse,
    StockOutRequest,
)

logger = logging.getLogger(__name__)

MAX_STOCK_QUANTITY = 2_147_483_647


def add_movement_record(
    session: Session,
    *,
    product: Product,
    movement_type: MovementType,
    quantity: int,
    previous_quantity: int,
    new_quantity: int,
    reason: str,
    notes: str | None,
    user_id: UUID,
    supplier_id: UUID | None = None,
) -> StockMovement:
    """Add an immutable movement row without committing.

    The caller owns the product row lock and transaction. This helper is used by
    stock operations, product creation with initial stock, and CSV import.
    """
    cleaned_notes = notes.strip() if notes and notes.strip() else None
    movement = StockMovement(
        organization_id=product.organization_id,
        product_id=product.id,
        movement_type=movement_type.value,
        quantity=quantity,
        previous_quantity=previous_quantity,
        new_quantity=new_quantity,
        reason=reason.strip(),
        notes=cleaned_notes,
        supplier_id=supplier_id,
        created_by_id=user_id,
    )
    session.add(movement)
    session.flush()
    return movement


def _get_movement_or_404(
    session: Session,
    organization_id: UUID,
    movement_id: UUID,
) -> StockMovement:
    movement = stock_queries.get_movement(session, organization_id, movement_id)
    if movement is None:
        raise NotFoundError("movement_not_found", "Stock movement not found")
    return movement


def get_movement_response(
    session: Session,
    organization_id: UUID,
    movement_id: UUID,
) -> StockMovementResponse:
    return stock_queries.movement_to_response(
        _get_movement_or_404(session, organization_id, movement_id)
    )


def list_movements(
    session: Session,
    filters: MovementFilters,
    *,
    sort_by: MovementSortField = "created_at",
    sort_order: SortOrder = "desc",
    params: PageParams,
) -> tuple[list[StockMovementResponse], int]:
    movements, total = stock_queries.list_movements(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
        offset=params.offset,
        limit=params.page_size,
    )
    return [stock_queries.movement_to_response(movement) for movement in movements], total


def create_movement(
    session: Session,
    *,
    organization_id: UUID,
    user_id: UUID,
    payload: StockInRequest | StockOutRequest | AdjustmentRequest,
) -> StockMovementResponse:
    product = session.scalar(
        select(Product)
        .where(
            Product.id == payload.product_id,
            Product.organization_id == organization_id,
        )
        .with_for_update()
    )
    if product is None:
        raise NotFoundError("product_not_found", "Product not found")
    if product.archived_at is not None:
        raise ConflictError("product_archived", "Archived products cannot be moved")

    previous_quantity = product.quantity
    supplier_snapshot: UUID | None = None

    if isinstance(payload, StockInRequest):
        movement_type = MovementType.IN
        movement_quantity = payload.quantity
        new_quantity = previous_quantity + payload.quantity
        if new_quantity > MAX_STOCK_QUANTITY:
            raise ConflictError(
                "quantity_limit_exceeded",
                "The resulting quantity exceeds the supported limit",
            )
        supplier_snapshot = product.supplier_id
    elif isinstance(payload, StockOutRequest):
        if payload.quantity > previous_quantity:
            raise ConflictError(
                "insufficient_stock",
                "Not enough stock available",
                {"available": previous_quantity, "requested": payload.quantity},
            )
        movement_type = MovementType.OUT
        movement_quantity = payload.quantity
        new_quantity = previous_quantity - payload.quantity
    else:
        new_quantity = payload.new_quantity
        if new_quantity == previous_quantity:
            raise BadRequestError(
                "adjustment_no_change",
                "New quantity must differ from the current quantity",
            )
        movement_type = MovementType.ADJUSTMENT
        movement_quantity = abs(new_quantity - previous_quantity)

    movement = add_movement_record(
        session,
        product=product,
        movement_type=movement_type,
        quantity=movement_quantity,
        previous_quantity=previous_quantity,
        new_quantity=new_quantity,
        reason=payload.reason,
        notes=payload.notes,
        user_id=user_id,
        supplier_id=supplier_snapshot,
    )
    product.quantity = new_quantity

    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "movement_conflict",
            "Stock movement could not be recorded",
        ) from exc

    logger.info(
        "stock.movement",
        extra={
            "organization_id": str(organization_id),
            "movement_id": str(movement.id),
            "product_id": str(product.id),
            "movement_type": movement_type.value,
            "previous_quantity": previous_quantity,
            "new_quantity": new_quantity,
            "user_id": str(user_id),
        },
    )
    return get_movement_response(session, organization_id, movement.id)
