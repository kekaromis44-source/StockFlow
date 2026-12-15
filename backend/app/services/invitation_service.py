from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.core.security import generate_token, hash_token
from app.models import Invitation, Role, User
from app.schemas.invitation import InvitationCreateRequest, InvitationResponse

logger = logging.getLogger(__name__)


def build_accept_url(raw_token: str) -> str:
    return f"{get_settings().frontend_url.rstrip('/')}/invite/{raw_token}"


def invitation_to_response(
    invitation: Invitation,
    accept_url: str | None = None,
) -> InvitationResponse:
    return InvitationResponse(
        id=invitation.id,
        email=invitation.email,
        role=Role(invitation.role),
        expires_at=invitation.expires_at,
        created_at=invitation.created_at,
        accept_url=accept_url,
    )


def create_invitation(
    session: Session,
    organization_id: UUID,
    created_by_id: UUID,
    payload: InvitationCreateRequest,
) -> tuple[Invitation, str]:
    settings = get_settings()
    now = datetime.now(UTC)

    existing_user = session.scalar(select(User.id).where(User.email == payload.email))
    if existing_user is not None:
        raise ConflictError("email_registered", "A user with this email already exists")

    existing_invitation = session.scalar(
        select(Invitation).where(
            Invitation.organization_id == organization_id,
            func.lower(Invitation.email) == payload.email,
            Invitation.accepted_at.is_(None),
        )
    )
    if existing_invitation is not None:
        if existing_invitation.expires_at > now:
            raise ConflictError(
                "invitation_pending",
                "A pending invitation already exists for this email",
            )
        session.delete(existing_invitation)
        session.flush()

    raw_token = generate_token()
    invitation = Invitation(
        organization_id=organization_id,
        email=payload.email,
        role=payload.role.value,
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(days=settings.invitation_expire_days),
        created_by_id=created_by_id,
    )
    session.add(invitation)
    session.commit()
    session.refresh(invitation)

    logger.info(
        "invitation.created",
        extra={
            "organization_id": str(organization_id),
            "invitation_id": str(invitation.id),
            "role": payload.role.value,
        },
    )
    return invitation, raw_token


def list_invitations(
    session: Session,
    organization_id: UUID,
    params: PageParams,
) -> tuple[list[Invitation], int]:
    conditions = (
        Invitation.organization_id == organization_id,
        Invitation.accepted_at.is_(None),
    )
    total = session.scalar(select(func.count()).select_from(Invitation).where(*conditions)) or 0
    items = list(
        session.scalars(
            select(Invitation)
            .where(*conditions)
            .order_by(Invitation.created_at.desc())
            .offset(params.offset)
            .limit(params.page_size)
        )
    )
    return items, total


def revoke_invitation(
    session: Session,
    organization_id: UUID,
    invitation_id: UUID,
) -> None:
    invitation = session.scalar(
        select(Invitation).where(
            Invitation.id == invitation_id,
            Invitation.organization_id == organization_id,
        )
    )
    if invitation is None:
        raise NotFoundError("invitation_not_found", "Invitation not found")
    if invitation.accepted_at is not None:
        raise ConflictError("invitation_accepted", "Accepted invitations cannot be revoked")

    session.delete(invitation)
    session.commit()
    logger.info(
        "invitation.revoked",
        extra={
            "organization_id": str(organization_id),
            "invitation_id": str(invitation_id),
        },
    )
