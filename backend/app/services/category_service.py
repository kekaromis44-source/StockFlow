from __future__ import annotations

import logging
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.core.validators import escape_like
from app.models import Category, Product
from app.schemas.category import (
    CategoryCreateRequest,
    CategoryResponse,
    CategorySortField,
    CategoryUpdateRequest,
)
from app.schemas.common import SortOrder

logger = logging.getLogger(__name__)
ZERO = Decimal("0.00")


def _to_response(
    category: Category,
    product_count: int,
    total_stock_value: Decimal | int | float,
) -> CategoryResponse:
    return CategoryResponse(
        id=category.id,
        name=category.name,
        color=category.color,
        product_count=int(product_count or 0),
        total_stock_value=Decimal(total_stock_value or 0).quantize(Decimal("0.01")),
        created_at=category.created_at,
        updated_at=category.updated_at,
    )


def _get_category(
    session: Session,
    organization_id: UUID,
    category_id: UUID,
    *,
    lock: bool = False,
) -> Category:
    statement = select(Category).where(
        Category.id == category_id,
        Category.organization_id == organization_id,
    )
    if lock:
        statement = statement.with_for_update()
    category = session.scalar(statement)
    if category is None:
        raise NotFoundError("category_not_found", "Category not found")
    return category


def _stats(session: Session, organization_id: UUID, category_id: UUID) -> tuple[int, Decimal]:
    row = session.execute(
        select(
            func.count(Product.id),
            func.coalesce(func.sum(Product.quantity * Product.cost_price), 0),
        ).where(
            Product.organization_id == organization_id,
            Product.category_id == category_id,
            Product.archived_at.is_(None),
        )
    ).one()
    return int(row[0] or 0), Decimal(row[1] or 0).quantize(Decimal("0.01"))


def _ensure_name_available(
    session: Session,
    organization_id: UUID,
    name: str,
    *,
    exclude_category_id: UUID | None = None,
) -> None:
    statement = select(Category.id).where(
        Category.organization_id == organization_id,
        func.lower(Category.name) == name.lower(),
    )
    if exclude_category_id is not None:
        statement = statement.where(Category.id != exclude_category_id)
    if session.scalar(statement) is not None:
        raise ConflictError("category_name_taken", "A category with this name already exists")


def list_categories(
    session: Session,
    organization_id: UUID,
    params: PageParams,
    *,
    q: str | None = None,
    sort_by: CategorySortField = "name",
    sort_order: SortOrder = "asc",
) -> tuple[list[CategoryResponse], int]:
    conditions = [Category.organization_id == organization_id]
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(Category.name.ilike(pattern, escape="\\"))

    total = session.scalar(select(func.count()).select_from(Category).where(*conditions)) or 0

    stats = (
        select(
            Product.category_id.label("category_id"),
            func.count(Product.id).label("product_count"),
            func.coalesce(func.sum(Product.quantity * Product.cost_price), 0).label(
                "total_stock_value"
            ),
        )
        .where(
            Product.organization_id == organization_id,
            Product.archived_at.is_(None),
        )
        .group_by(Product.category_id)
        .subquery()
    )
    product_count = func.coalesce(stats.c.product_count, 0)
    total_value = func.coalesce(stats.c.total_stock_value, 0)

    sort_columns = {
        "name": Category.name,
        "product_count": product_count,
        "total_stock_value": total_value,
        "created_at": Category.created_at,
    }
    expression = sort_columns[sort_by]
    ordered = expression.desc() if sort_order == "desc" else expression.asc()

    rows = session.execute(
        select(Category, product_count, total_value)
        .outerjoin(stats, stats.c.category_id == Category.id)
        .where(*conditions)
        .order_by(ordered, Category.name.asc(), Category.id.asc())
        .offset(params.offset)
        .limit(params.page_size)
    ).all()
    return [_to_response(row[0], row[1], row[2]) for row in rows], total


def get_category_response(
    session: Session,
    organization_id: UUID,
    category_id: UUID,
) -> CategoryResponse:
    category = _get_category(session, organization_id, category_id)
    product_count, total_value = _stats(session, organization_id, category_id)
    return _to_response(category, product_count, total_value)


def create_category(
    session: Session,
    organization_id: UUID,
    payload: CategoryCreateRequest,
) -> CategoryResponse:
    _ensure_name_available(session, organization_id, payload.name)
    category = Category(
        organization_id=organization_id,
        name=payload.name,
        color=payload.color,
    )
    session.add(category)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "category_name_taken",
            "A category with this name already exists",
        ) from exc
    session.refresh(category)
    logger.info(
        "category.created",
        extra={"organization_id": str(organization_id), "category_id": str(category.id)},
    )
    return _to_response(category, 0, ZERO)


def update_category(
    session: Session,
    organization_id: UUID,
    category_id: UUID,
    payload: CategoryUpdateRequest,
) -> CategoryResponse:
    category = _get_category(session, organization_id, category_id, lock=True)
    fields = payload.model_fields_set
    if "name" in fields and payload.name is not None:
        _ensure_name_available(
            session,
            organization_id,
            payload.name,
            exclude_category_id=category.id,
        )
        category.name = payload.name
    if "color" in fields and payload.color is not None:
        category.color = payload.color
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "category_name_taken",
            "A category with this name already exists",
        ) from exc
    session.refresh(category)
    product_count, total_value = _stats(session, organization_id, category.id)
    logger.info(
        "category.updated",
        extra={"organization_id": str(organization_id), "category_id": str(category.id)},
    )
    return _to_response(category, product_count, total_value)


def delete_category(session: Session, organization_id: UUID, category_id: UUID) -> None:
    category = _get_category(session, organization_id, category_id, lock=True)
    product_count = (
        session.scalar(
            select(func.count())
            .select_from(Product)
            .where(
                Product.organization_id == organization_id,
                Product.category_id == category.id,
            )
        )
        or 0
    )
    if product_count > 0:
        raise ConflictError(
            "category_in_use",
            "Category cannot be deleted while products reference it",
            {"product_count": int(product_count)},
        )
    session.delete(category)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "category_in_use",
            "Category cannot be deleted while products reference it",
        ) from exc
    logger.info(
        "category.deleted",
        extra={"organization_id": str(organization_id), "category_id": str(category_id)},
    )
