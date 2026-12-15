from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, or_, select, text, update
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.core.validators import escape_like
from app.models import Membership, RefreshSession, Role, User
from app.schemas.user import UserSummary, UserUpdateRequest

logger = logging.getLogger(__name__)

MEMBERSHIP_LOCK_KEY = 0x53544F434B465553


def user_to_summary(user: User, membership: Membership) -> UserSummary:
    return UserSummary(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=Role(membership.role),
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def list_users(
    session: Session,
    organization_id: UUID,
    params: PageParams,
    q: str | None = None,
    role: Role | None = None,
    is_active: bool | None = None,
) -> tuple[list[UserSummary], int]:
    filters = [Membership.organization_id == organization_id]
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        filters.append(
            or_(
                User.full_name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )
    if role is not None:
        filters.append(Membership.role == role.value)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))

    total = (
        session.scalar(
            select(func.count())
            .select_from(User)
            .join(Membership, Membership.user_id == User.id)
            .where(*filters)
        )
        or 0
    )
    rows = session.execute(
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(*filters)
        .order_by(User.full_name.asc(), User.email.asc())
        .offset(params.offset)
        .limit(params.page_size)
    ).all()
    return [user_to_summary(user, membership) for user, membership in rows], total


def update_user(
    session: Session,
    organization_id: UUID,
    target_user_id: UUID,
    payload: UserUpdateRequest,
    actor_user_id: UUID,
) -> UserSummary:
    session.execute(
        text("SELECT pg_advisory_xact_lock(:key)"),
        {"key": MEMBERSHIP_LOCK_KEY},
    )

    row = session.execute(
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(
            User.id == target_user_id,
            Membership.organization_id == organization_id,
        )
        .with_for_update()
    ).first()
    if row is None:
        raise NotFoundError("user_not_found", "User not found")

    user, membership = row
    new_role = payload.role.value if payload.role is not None else membership.role
    new_active = payload.is_active if payload.is_active is not None else user.is_active

    if target_user_id == actor_user_id and payload.is_active is False:
        raise ConflictError("cannot_deactivate_self", "You cannot deactivate your own account")

    if (
        membership.role == Role.ADMIN.value
        and user.is_active
        and (new_role != Role.ADMIN.value or not new_active)
    ):
        active_admins = (
            session.scalar(
                select(func.count())
                .select_from(Membership)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organization_id == organization_id,
                    Membership.role == Role.ADMIN.value,
                    User.is_active.is_(True),
                )
            )
            or 0
        )
        if active_admins <= 1:
            raise ConflictError(
                "last_admin",
                "The organization must keep at least one active administrator",
            )

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.role is not None:
        membership.role = new_role
    if payload.is_active is not None:
        user.is_active = new_active
        if not new_active:
            session.execute(
                update(RefreshSession)
                .where(
                    RefreshSession.user_id == user.id,
                    RefreshSession.revoked_at.is_(None),
                )
                .values(revoked_at=datetime.now(UTC))
            )

    session.commit()
    session.refresh(user)
    session.refresh(membership)

    logger.info(
        "user.updated",
        extra={
            "organization_id": str(organization_id),
            "actor_user_id": str(actor_user_id),
            "target_user_id": str(target_user_id),
        },
    )
    return user_to_summary(user, membership)
