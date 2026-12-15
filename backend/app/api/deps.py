from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.pagination import PageParams, page_params
from app.core.security import TokenError, decode_access_token
from app.db.session import get_db
from app.models import Membership, Organization, RefreshSession, Role, User

bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


@dataclass(frozen=True, slots=True)
class AuthContext:
    user: User
    membership: Membership
    organization: Organization
    session_id: UUID
    role: Role


def get_auth_context(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    session: Annotated[Session, Depends(get_db)],
) -> AuthContext:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError()

    try:
        payload = decode_access_token(credentials.credentials)
    except TokenError as exc:
        raise UnauthorizedError("invalid_token", "Invalid or expired access token") from exc

    try:
        user_id = UUID(str(payload["sub"]))
        session_id = UUID(str(payload["sid"]))
    except (KeyError, ValueError) as exc:
        raise UnauthorizedError("invalid_token", "Invalid or expired access token") from exc

    row = session.execute(
        select(User, Membership, Organization, RefreshSession)
        .join(Membership, Membership.user_id == User.id)
        .join(Organization, Organization.id == Membership.organization_id)
        .join(RefreshSession, RefreshSession.id == session_id)
        .where(User.id == user_id, RefreshSession.user_id == User.id)
    ).first()
    if row is None:
        raise UnauthorizedError("session_invalid", "Session is invalid")

    user, membership, organization, refresh_session = row
    now = datetime.now(UTC)
    if not user.is_active:
        raise UnauthorizedError("account_inactive", "This account is inactive")
    if refresh_session.revoked_at is not None or refresh_session.expires_at <= now:
        raise UnauthorizedError("session_expired", "Session has expired")

    try:
        role = Role(membership.role)
    except ValueError as exc:
        raise UnauthorizedError("session_invalid", "Session is invalid") from exc

    return AuthContext(
        user=user,
        membership=membership,
        organization=organization,
        session_id=session_id,
        role=role,
    )


def require_roles(*allowed: Role) -> Callable[..., AuthContext]:
    def dependency(context: Annotated[AuthContext, Depends(get_auth_context)]) -> AuthContext:
        if context.role not in allowed:
            raise ForbiddenError()
        return context

    return dependency


CurrentContext = Annotated[AuthContext, Depends(get_auth_context)]
AdminContext = Annotated[AuthContext, Depends(require_roles(Role.ADMIN))]
ManagerContext = Annotated[AuthContext, Depends(require_roles(Role.ADMIN, Role.MANAGER))]
DbSession = Annotated[Session, Depends(get_db)]
PageParamsDep = Annotated[PageParams, Depends(page_params)]
