from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import CurrentContext, DbSession, PageParamsDep
from app.core.pagination import build_page
from app.models.enums import ProductStatus
from app.schemas.alert import AlertSortField, AlertSummary
from app.schemas.common import Page, SortOrder
from app.schemas.product import ProductResponse
from app.services import alert_service

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get(
    "/summary",
    response_model=AlertSummary,
    summary="Get low-stock and out-of-stock counts",
)
def get_alert_summary(context: CurrentContext, session: DbSession) -> AlertSummary:
    return alert_service.get_alert_summary(session, context.organization.id)


@router.get(
    "",
    response_model=Page[ProductResponse],
    summary="List products that are low on stock or out of stock",
)
def list_alerts(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    status: Literal["low_stock", "out_of_stock"] | None = None,
    category_id: UUID | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort_by: AlertSortField = "status",
    sort_order: SortOrder = "asc",
) -> Page[ProductResponse]:
    status_enum = ProductStatus(status) if status is not None else None
    items, total = alert_service.list_alerts(
        session,
        context.organization.id,
        params,
        status=status_enum,
        category_id=category_id,
        q=q,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return build_page(items, total, params)
