from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    UnauthorizedError,
)
from app.core.security import (
    create_access_token,
    generate_token,
    hash_password,
    hash_token,
    verify_password_or_dummy,
)
from app.models import Invitation, Membership, Organization, RefreshSession, Role, User
from app.schemas.auth import (
    AcceptInvitationRequest,
    ChangePasswordRequest,
    CurrentUser,
    LoginRequest,
    SetupRequest,
    TokenResponse,
)

logger = logging.getLogger(__name__)

SETUP_LOCK_KEY = 0x53544F434B465345


@dataclass(frozen=True, slots=True)
class AuthResult:
    response: TokenResponse
    refresh_token: str


def build_current_user(
    user: User,
    membership: Membership,
    organization: Organization,
) -> CurrentUser:
    return CurrentUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=Role(membership.role),
        organization_id=organization.id,
        organization_name=organization.name,
        currency=organization.currency,
        timezone=organization.timezone,
    )


def _issue_tokens(
    session: Session,
    user: User,
    membership: Membership,
    organization: Organization,
    user_agent: str | None,
    ip_address: str | None,
) -> AuthResult:
    settings = get_settings()
    raw_refresh_token = generate_token()
    now = datetime.now(UTC)
    refresh_session = RefreshSession(
        user_id=user.id,
        token_hash=hash_token(raw_refresh_token),
        expires_at=now + timedelta(days=settings.refresh_token_expire_days),
        user_agent=user_agent[:255] if user_agent else None,
        ip_address=ip_address[:45] if ip_address else None,
    )
    session.add(refresh_session)
    session.flush()

    access_token, expires_in = create_access_token(user.id, refresh_session.id)
    response = TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=build_current_user(user, membership, organization),
    )
    return AuthResult(response=response, refresh_token=raw_refresh_token)


def _find_membership_and_organization(
    session: Session,
    user_id: UUID,
) -> tuple[Membership, Organization] | None:
    row = session.execute(
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(Membership.user_id == user_id)
    ).first()
    if row is None:
        return None
    membership, organization = row
    return membership, organization


def setup_status(session: Session) -> bool:
    count = session.scalar(select(func.count()).select_from(Organization))
    return (count or 0) == 0


def setup_organization(
    session: Session,
    payload: SetupRequest,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> AuthResult:
    session.execute(
        text("SELECT pg_advisory_xact_lock(:key)"),
        {"key": SETUP_LOCK_KEY},
    )
    if not setup_status(session):
        raise ConflictError("setup_completed", "StockFlow is already configured")

    existing_user = session.scalar(select(User.id).where(User.email == payload.email))
    if existing_user is not None:
        raise ConflictError("email_registered", "A user with this email already exists")

    organization = Organization(
        name=payload.organization_name,
        currency=payload.currency,
        timezone=payload.timezone,
    )
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
    )
    session.add_all([organization, user])
    session.flush()

    membership = Membership(
        organization_id=organization.id,
        user_id=user.id,
        role=Role.ADMIN.value,
    )
    session.add(membership)
    session.flush()

    try:
        result = _issue_tokens(session, user, membership, organization, user_agent, ip_address)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError("setup_conflict", "Setup could not be completed") from exc

    logger.info(
        "auth.setup_completed",
        extra={"organization_id": str(organization.id), "user_id": str(user.id)},
    )
    return result


def login(
    session: Session,
    payload: LoginRequest,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> AuthResult:
    user = session.scalar(select(User).where(User.email == payload.email))
    if user is None:
        verify_password_or_dummy(payload.password, None)
        logger.warning("auth.login_failed")
        raise UnauthorizedError("invalid_credentials", "Invalid email or password")

    if not verify_password_or_dummy(payload.password, user.password_hash):
        logger.warning("auth.login_failed")
        raise UnauthorizedError("invalid_credentials", "Invalid email or password")

    if not user.is_active:
        raise ForbiddenError("account_inactive", "This account is inactive")

    membership_and_org = _find_membership_and_organization(session, user.id)
    if membership_and_org is None:
        raise ForbiddenError("membership_required", "No organization membership found")
    membership, organization = membership_and_org

    user.last_login_at = datetime.now(UTC)
    result = _issue_tokens(session, user, membership, organization, user_agent, ip_address)
    session.commit()

    logger.info(
        "auth.login",
        extra={
            "organization_id": str(organization.id),
            "user_id": str(user.id),
            "role": membership.role,
        },
    )
    return result


def refresh(
    session: Session,
    raw_refresh_token: str,
) -> TokenResponse:
    row = session.execute(
        select(RefreshSession, User, Membership, Organization)
        .join(User, User.id == RefreshSession.user_id)
        .join(Membership, Membership.user_id == User.id)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(RefreshSession.token_hash == hash_token(raw_refresh_token))
    ).first()
    if row is None:
        raise UnauthorizedError("invalid_refresh_token", "Refresh session is invalid")

    refresh_session, user, membership, organization = row
    now = datetime.now(UTC)
    if refresh_session.revoked_at is not None or refresh_session.expires_at <= now:
        raise UnauthorizedError("refresh_session_expired", "Refresh session has expired")
    if not user.is_active:
        raise UnauthorizedError("account_inactive", "This account is inactive")

    refresh_session.last_used_at = now
    access_token, expires_in = create_access_token(user.id, refresh_session.id)
    session.commit()

    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=build_current_user(user, membership, organization),
    )


def logout(session: Session, raw_refresh_token: str | None) -> None:
    if not raw_refresh_token:
        return

    refresh_session = session.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == hash_token(raw_refresh_token))
    )
    if refresh_session is None or refresh_session.revoked_at is not None:
        return

    refresh_session.revoked_at = datetime.now(UTC)
    session.commit()
    logger.info("auth.logout", extra={"user_id": str(refresh_session.user_id)})


def change_password(
    session: Session,
    user: User,
    current_session_id: UUID,
    payload: ChangePasswordRequest,
) -> None:
    if not verify_password_or_dummy(payload.current_password, user.password_hash):
        raise BadRequestError("invalid_current_password", "Current password is incorrect")
    if verify_password_or_dummy(payload.new_password, user.password_hash):
        raise BadRequestError(
            "password_reused",
            "New password must be different from the current password",
        )

    now = datetime.now(UTC)
    user.password_hash = hash_password(payload.new_password)
    session.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.id != current_session_id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    session.commit()
    logger.info("auth.password_changed", extra={"user_id": str(user.id)})


def accept_invitation(
    session: Session,
    payload: AcceptInvitationRequest,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> AuthResult:
    invitation = session.scalar(
        select(Invitation)
        .where(Invitation.token_hash == hash_token(payload.token))
        .with_for_update()
    )
    if invitation is None or invitation.accepted_at is not None:
        raise BadRequestError(
            "invitation_invalid",
            "Invitation is invalid or has already been used",
        )

    now = datetime.now(UTC)
    if invitation.expires_at <= now:
        raise BadRequestError("invitation_expired", "Invitation has expired")

    existing_user = session.scalar(select(User.id).where(User.email == invitation.email))
    if existing_user is not None:
        raise ConflictError("email_registered", "A user with this email already exists")

    organization = session.get(Organization, invitation.organization_id)
    if organization is None:
        raise ConflictError("organization_missing", "Organization no longer exists")

    user = User(
        email=invitation.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
    )
    session.add(user)
    session.flush()

    membership = Membership(
        organization_id=invitation.organization_id,
        user_id=user.id,
        role=invitation.role,
    )
    session.add(membership)
    session.flush()
    invitation.accepted_at = now

    try:
        result = _issue_tokens(session, user, membership, organization, user_agent, ip_address)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError("invitation_conflict", "Invitation could not be accepted") from exc

    logger.info(
        "invitation.accepted",
        extra={
            "organization_id": str(organization.id),
            "user_id": str(user.id),
            "invitation_id": str(invitation.id),
            "role": invitation.role,
        },
    )
    return result
