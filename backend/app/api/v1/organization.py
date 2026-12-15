from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import AdminContext, CurrentContext, DbSession
from app.schemas.organization import OrganizationResponse, OrganizationUpdateRequest
from app.services import organization_service

router = APIRouter(prefix="/organization", tags=["organization"])


@router.get(
    "",
    response_model=OrganizationResponse,
    summary="Get the current organization profile",
)
def get_organization(context: CurrentContext) -> OrganizationResponse:
    return OrganizationResponse.model_validate(context.organization)


@router.patch(
    "",
    response_model=OrganizationResponse,
    summary="Update organization profile and settings",
)
def update_organization(
    payload: OrganizationUpdateRequest,
    context: AdminContext,
    session: DbSession,
) -> OrganizationResponse:
    organization = organization_service.update_organization(
        session,
        context.organization,
        payload,
    )
    return OrganizationResponse.model_validate(organization)
