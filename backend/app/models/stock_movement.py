from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import MOVEMENT_TYPE_SQL
from app.models.mixins import UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.organization import Organization
    from app.models.product import Product
    from app.models.supplier import Supplier
    from app.models.user import User


class StockMovement(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "stock_movements"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("previous_quantity >= 0", name="previous_quantity_non_negative"),
        CheckConstraint("new_quantity >= 0", name="new_quantity_non_negative"),
        CheckConstraint(f"movement_type IN ({MOVEMENT_TYPE_SQL})", name="movement_type_valid"),
        CheckConstraint(
            "(movement_type = 'in' AND new_quantity = previous_quantity + quantity) OR "
            "(movement_type = 'out' AND new_quantity = previous_quantity - quantity) OR "
            "(movement_type = 'adjustment' AND new_quantity <> previous_quantity "
            "AND abs(new_quantity - previous_quantity) = quantity)",
            name="type_consistency",
        ),
        CheckConstraint("movement_type = 'in' OR supplier_id IS NULL", name="supplier_only_for_in"),
        CheckConstraint("length(trim(reason)) > 0", name="reason_not_blank"),
        Index(
            "ix_stock_movements_organization_id_created_at",
            "organization_id",
            "created_at",
        ),
        Index("ix_stock_movements_product_id_created_at", "product_id", "created_at"),
        Index(
            "ix_stock_movements_organization_id_movement_type_created_at",
            "organization_id",
            "movement_type",
            "created_at",
        ),
        Index(
            "ix_stock_movements_organization_id_supplier_id_created_at",
            "organization_id",
            "supplier_id",
            "created_at",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
    )
    movement_type: Mapped[str] = mapped_column(String(16), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    previous_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    new_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(String(160), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("suppliers.id", ondelete="RESTRICT"),
        nullable=True,
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    organization: Mapped[Organization] = relationship(back_populates="stock_movements")
    product: Mapped[Product] = relationship(back_populates="movements")
    supplier: Mapped[Supplier | None] = relationship(back_populates="stock_movements")
    created_by: Mapped[User] = relationship(foreign_keys=[created_by_id])
