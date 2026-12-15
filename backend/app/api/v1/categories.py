from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response, status

from app.api.deps import CurrentContext, DbSession, ManagerContext, PageParamsDep
from app.core.pagination import build_page
from app.schemas.category import (
    CategoryCreateRequest,
    CategoryResponse,
    CategorySortField,
    CategoryUpdateRequest,
)
from app.schemas.common import Page, SortOrder
from app.services import category_service

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get(
    "",
    response_model=Page[CategoryResponse],
    summary="List categories with product counts and stock value",
)
def list_categories(
    context: CurrentContext,
    session: DbSession,
    params: PageParamsDep,
    q: Annotated[str | None, Query(max_length=80)] = None,
    sort_by: CategorySortField = "name",
    sort_order: SortOrder = "asc",
) -> Page[CategoryResponse]:
    items, total = category_service.list_categories(
        session,
        context.organization.id,
        params,
        q=q,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return build_page(items, total, params)


@router.post(
    "",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a category",
)
def create_category(
    payload: CategoryCreateRequest,
    context: ManagerContext,
    session: DbSession,
) -> CategoryResponse:
    return category_service.create_category(session, context.organization.id, payload)


@router.get(
    "/{category_id}",
    response_model=CategoryResponse,
    summary="Get a category",
)
def get_category(
    category_id: UUID,
    context: CurrentContext,
    session: DbSession,
) -> CategoryResponse:
    return category_service.get_category_response(
        session,
        context.organization.id,
        category_id,
    )


@router.patch(
    "/{category_id}",
    response_model=CategoryResponse,
    summary="Update a category",
)
def update_category(
    category_id: UUID,
    payload: CategoryUpdateRequest,
    context: ManagerContext,
    session: DbSession,
) -> CategoryResponse:
    return category_service.update_category(
        session,
        context.organization.id,
        category_id,
        payload,
    )


@router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an unused category",
)
def delete_category(
    category_id: UUID,
    context: ManagerContext,
    session: DbSession,
) -> Response:
    category_service.delete_category(session, context.organization.id, category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
