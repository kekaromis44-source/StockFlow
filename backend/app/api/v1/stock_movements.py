from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentContext, DbSession, ManagerContext, PageParamsDep
from app.core.pagination import build_page
from app.models.enums import MovementType
from app.repositories.stock_queries import MovementFilters
from app.schemas.common import Page, SortOrder
from app.schemas.stock_movement import (
    MovementSortField,
    StockMovementCreateRequest,
    StockMovementResponse,
)
from app.services import stock_service

router = APIRouter(prefix="/stock-movements", tags=["stock-movements"])


@router.get(
    "",
    response_model=Page[StockMovementResponse],
    summary="List immutable stock movement history",
)
def list_movements(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    product_id: UUID | None = None,
    movement_type: MovementType | None = None,
    category_id: UUID | None = None,
    supplier_id: UUID | None = None,
    created_by_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort_by: MovementSortField = "created_at",
    sort_order: SortOrder = "desc",
) -> Page[StockMovementResponse]:
    filters = MovementFilters(
        organization_id=context.organization.id,
        product_id=product_id,
        movement_type=movement_type,
        category_id=category_id,
        supplier_id=supplier_id,
        created_by_id=created_by_id,
        date_from=date_from,
        date_to=date_to,
        timezone=context.organization.timezone,
        q=q,
    )
    items, total = stock_service.list_movements(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
        params=params,
    )
    return build_page(items, total, params)


@router.post(
    "",
    response_model=StockMovementResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record a stock-in, stock-out, or adjustment operation",
)
def create_movement(
    payload: StockMovementCreateRequest,
    context: ManagerContext,
    session: DbSession,
) -> StockMovementResponse:
    return stock_service.create_movement(
        session,
        organization_id=context.organization.id,
        user_id=context.user.id,
        payload=payload,
    )


@router.get(
    "/{movement_id}",
    response_model=StockMovementResponse,
    summary="Get a stock movement",
)
def get_movement(
    movement_id: UUID,
    context: CurrentContext,
    session: DbSession,
) -> StockMovementResponse:
    return stock_service.get_movement_response(
        session,
        context.organization.id,
        movement_id,
    )
