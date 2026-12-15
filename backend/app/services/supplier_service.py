from __future__ import annotations

import logging
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import PageParams
from app.core.validators import escape_like
from app.models import MovementType, Product, StockMovement, Supplier
from app.schemas.common import SortOrder
from app.schemas.supplier import (
    SupplierCreateRequest,
    SupplierDetailResponse,
    SupplierResponse,
    SupplierSortField,
    SupplierUpdateRequest,
)

logger = logging.getLogger(__name__)


def _base_fields(supplier: Supplier) -> dict:
    return {
        "id": supplier.id,
        "company_name": supplier.company_name,
        "contact_person": supplier.contact_person,
        "email": supplier.email,
        "phone": supplier.phone,
        "address": supplier.address,
        "notes": supplier.notes,
        "created_at": supplier.created_at,
        "updated_at": supplier.updated_at,
    }


def _to_response(supplier: Supplier, product_count: int) -> SupplierResponse:
    return SupplierResponse(**_base_fields(supplier), product_count=int(product_count or 0))


def _to_detail(
    supplier: Supplier,
    product_count: int,
    stock_in_count: int,
    total_stock_value: Decimal,
) -> SupplierDetailResponse:
    return SupplierDetailResponse(
        **_base_fields(supplier),
        product_count=int(product_count or 0),
        stock_in_count=int(stock_in_count or 0),
        total_stock_value=Decimal(total_stock_value or 0).quantize(Decimal("0.01")),
    )


def get_supplier(
    session: Session,
    organization_id: UUID,
    supplier_id: UUID,
    *,
    lock: bool = False,
) -> Supplier:
    statement = select(Supplier).where(
        Supplier.id == supplier_id,
        Supplier.organization_id == organization_id,
    )
    if lock:
        statement = statement.with_for_update()
    supplier = session.scalar(statement)
    if supplier is None:
        raise NotFoundError("supplier_not_found", "Supplier not found")
    return supplier


def _active_stats(
    session: Session,
    organization_id: UUID,
    supplier_id: UUID,
) -> tuple[int, Decimal]:
    row = session.execute(
        select(
            func.count(Product.id),
            func.coalesce(func.sum(Product.quantity * Product.cost_price), 0),
        ).where(
            Product.organization_id == organization_id,
            Product.supplier_id == supplier_id,
            Product.archived_at.is_(None),
        )
    ).one()
    return int(row[0] or 0), Decimal(row[1] or 0).quantize(Decimal("0.01"))


def _stock_in_count(session: Session, organization_id: UUID, supplier_id: UUID) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(StockMovement)
            .where(
                StockMovement.organization_id == organization_id,
                StockMovement.supplier_id == supplier_id,
                StockMovement.movement_type == MovementType.IN.value,
            )
        )
        or 0
    )


def _ensure_name_available(
    session: Session,
    organization_id: UUID,
    company_name: str,
    *,
    exclude_supplier_id: UUID | None = None,
) -> None:
    statement = select(Supplier.id).where(
        Supplier.organization_id == organization_id,
        func.lower(Supplier.company_name) == company_name.lower(),
    )
    if exclude_supplier_id is not None:
        statement = statement.where(Supplier.id != exclude_supplier_id)
    if session.scalar(statement) is not None:
        raise ConflictError("supplier_name_taken", "A supplier with this name already exists")


def list_suppliers(
    session: Session,
    organization_id: UUID,
    params: PageParams,
    *,
    q: str | None = None,
    sort_by: SupplierSortField = "company_name",
    sort_order: SortOrder = "asc",
) -> tuple[list[SupplierResponse], int]:
    conditions = [Supplier.organization_id == organization_id]
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        conditions.append(
            or_(
                Supplier.company_name.ilike(pattern, escape="\\"),
                Supplier.contact_person.ilike(pattern, escape="\\"),
                Supplier.email.ilike(pattern, escape="\\"),
            )
        )

    total = session.scalar(select(func.count()).select_from(Supplier).where(*conditions)) or 0
    stats = (
        select(
            Product.supplier_id.label("supplier_id"),
            func.count(Product.id).label("product_count"),
        )
        .where(
            Product.organization_id == organization_id,
            Product.archived_at.is_(None),
            Product.supplier_id.is_not(None),
        )
        .group_by(Product.supplier_id)
        .subquery()
    )
    product_count = func.coalesce(stats.c.product_count, 0)
    sort_columns = {
        "company_name": Supplier.company_name,
        "product_count": product_count,
        "created_at": Supplier.created_at,
    }
    expression = sort_columns[sort_by]
    ordered = expression.desc() if sort_order == "desc" else expression.asc()

    rows = session.execute(
        select(Supplier, product_count)
        .outerjoin(stats, stats.c.supplier_id == Supplier.id)
        .where(*conditions)
        .order_by(ordered, Supplier.company_name.asc(), Supplier.id.asc())
        .offset(params.offset)
        .limit(params.page_size)
    ).all()
    return [_to_response(row[0], row[1]) for row in rows], total


def get_supplier_detail(
    session: Session,
    organization_id: UUID,
    supplier_id: UUID,
) -> SupplierDetailResponse:
    supplier = get_supplier(session, organization_id, supplier_id)
    product_count, total_value = _active_stats(session, organization_id, supplier_id)
    return _to_detail(
        supplier,
        product_count,
        _stock_in_count(session, organization_id, supplier_id),
        total_value,
    )


def create_supplier(
    session: Session,
    organization_id: UUID,
    payload: SupplierCreateRequest,
) -> SupplierDetailResponse:
    _ensure_name_available(session, organization_id, payload.company_name)
    supplier = Supplier(
        organization_id=organization_id,
        company_name=payload.company_name,
        contact_person=payload.contact_person,
        email=str(payload.email) if payload.email is not None else None,
        phone=payload.phone,
        address=payload.address,
        notes=payload.notes,
    )
    session.add(supplier)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "supplier_name_taken",
            "A supplier with this name already exists",
        ) from exc
    session.refresh(supplier)
    logger.info(
        "supplier.created",
        extra={
            "organization_id": str(organization_id),
            "supplier_id": str(supplier.id),
        },
    )
    return _to_detail(supplier, 0, 0, Decimal("0.00"))


def update_supplier(
    session: Session,
    organization_id: UUID,
    supplier_id: UUID,
    payload: SupplierUpdateRequest,
) -> SupplierDetailResponse:
    supplier = get_supplier(session, organization_id, supplier_id, lock=True)
    fields = payload.model_fields_set

    if "company_name" in fields and payload.company_name is not None:
        _ensure_name_available(
            session,
            organization_id,
            payload.company_name,
            exclude_supplier_id=supplier.id,
        )
        supplier.company_name = payload.company_name
    if "contact_person" in fields:
        supplier.contact_person = payload.contact_person
    if "email" in fields:
        supplier.email = str(payload.email) if payload.email is not None else None
    if "phone" in fields:
        supplier.phone = payload.phone
    if "address" in fields:
        supplier.address = payload.address
    if "notes" in fields:
        supplier.notes = payload.notes

    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "supplier_name_taken",
            "A supplier with this name already exists",
        ) from exc
    session.refresh(supplier)
    product_count, total_value = _active_stats(session, organization_id, supplier.id)
    logger.info(
        "supplier.updated",
        extra={
            "organization_id": str(organization_id),
            "supplier_id": str(supplier.id),
        },
    )
    return _to_detail(
        supplier,
        product_count,
        _stock_in_count(session, organization_id, supplier.id),
        total_value,
    )


def delete_supplier(session: Session, organization_id: UUID, supplier_id: UUID) -> None:
    supplier = get_supplier(session, organization_id, supplier_id, lock=True)
    product_count = (
        session.scalar(
            select(func.count())
            .select_from(Product)
            .where(
                Product.organization_id == organization_id,
                Product.supplier_id == supplier.id,
            )
        )
        or 0
    )
    movement_count = (
        session.scalar(
            select(func.count())
            .select_from(StockMovement)
            .where(
                StockMovement.organization_id == organization_id,
                StockMovement.supplier_id == supplier.id,
            )
        )
        or 0
    )
    if product_count > 0 or movement_count > 0:
        raise ConflictError(
            "supplier_in_use",
            "Supplier cannot be deleted while products or stock movements reference it",
            {"product_count": int(product_count), "movement_count": int(movement_count)},
        )
    session.delete(supplier)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "supplier_in_use",
            "Supplier cannot be deleted while products or stock movements reference it",
        ) from exc
    logger.info(
        "supplier.deleted",
        extra={
            "organization_id": str(organization_id),
            "supplier_id": str(supplier_id),
        },
    )
