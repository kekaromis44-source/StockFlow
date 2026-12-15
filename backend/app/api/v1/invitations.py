from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Response, status

from app.api.deps import AdminContext, DbSession, PageParamsDep
from app.core.pagination import build_page
from app.schemas.common import Page
from app.schemas.invitation import InvitationCreateRequest, InvitationResponse
from app.services import invitation_service

router = APIRouter(prefix="/invitations", tags=["invitations"])


@router.get(
    "",
    response_model=Page[InvitationResponse],
    summary="List pending invitations",
)
def list_invitations(
    context: AdminContext,
    session: DbSession,
    params: PageParamsDep,
) -> Page[InvitationResponse]:
    invitations, total = invitation_service.list_invitations(
        session,
        context.organization.id,
        params,
    )
    items = [invitation_service.invitation_to_response(invitation) for invitation in invitations]
    return build_page(items, total, params)


@router.post(
    "",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an invitation link",
)
def create_invitation(
    payload: InvitationCreateRequest,
    context: AdminContext,
    session: DbSession,
) -> InvitationResponse:
    invitation, raw_token = invitation_service.create_invitation(
        session,
        context.organization.id,
        context.user.id,
        payload,
    )
    return invitation_service.invitation_to_response(
        invitation,
        accept_url=invitation_service.build_accept_url(raw_token),
    )


@router.delete(
    "/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke a pending invitation",
)
def revoke_invitation(
    invitation_id: UUID,
    context: AdminContext,
    session: DbSession,
) -> Response:
    invitation_service.revoke_invitation(
        session,
        context.organization.id,
        invitation_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
