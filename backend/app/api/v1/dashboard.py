from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.deps import CurrentContext, DbSession
from app.schemas.dashboard import DashboardResponse
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get(
    "",
    response_model=DashboardResponse,
    summary="Get dashboard KPIs, charts, recent movements, alerts, and new products",
)
def get_dashboard(
    context: CurrentContext,
    session: DbSession,
    days: int = Query(default=30, ge=7, le=90),
) -> DashboardResponse:
    return dashboard_service.get_dashboard(
        session,
        context.organization.id,
        context.organization.timezone,
        days,
    )
