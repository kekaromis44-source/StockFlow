from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import AdminContext, DbSession, PageParamsDep
from app.core.pagination import build_page
from app.models.enums import Role
from app.schemas.common import Page
from app.schemas.user import UserSummary, UserUpdateRequest
from app.services import user_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get(
    "",
    response_model=Page[UserSummary],
    summary="List users in the current organization",
)
def list_users(
    context: AdminContext,
    session: DbSession,
    params: PageParamsDep,
    q: Annotated[str | None, Query(max_length=100)] = None,
    role: Role | None = None,
    is_active: bool | None = None,
) -> Page[UserSummary]:
    items, total = user_service.list_users(
        session,
        context.organization.id,
        params,
        q=q,
        role=role,
        is_active=is_active,
    )
    return build_page(items, total, params)


@router.patch(
    "/{user_id}",
    response_model=UserSummary,
    summary="Update a user's name, role, or active status",
)
def update_user(
    user_id: UUID,
    payload: UserUpdateRequest,
    context: AdminContext,
    session: DbSession,
) -> UserSummary:
    return user_service.update_user(
        session,
        context.organization.id,
        user_id,
        payload,
        context.user.id,
    )
