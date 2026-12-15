from __future__ import annotations

from decimal import Decimal

import pytest
from app.db.session import get_session_factory
from app.models import (
    Category,
    Membership,
    Product,
    StockMovement,
    Supplier,
    User,
)
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from tests.helpers import create_org_with_admin


def _product(
    organization_id,
    category_id,
    *,
    sku: str,
    name: str = "Product",
    barcode: str | None = None,
    quantity: int = 10,
) -> Product:
    return Product(
        organization_id=organization_id,
        category_id=category_id,
        name=name,
        sku=sku,
        barcode=barcode,
        quantity=quantity,
        min_stock=2,
        cost_price=Decimal("10.00"),
        selling_price=Decimal("15.00"),
    )


def test_sku_and_barcode_uniqueness_per_organization():
    org_a, _ = create_org_with_admin("Org A", "a@example.com")
    org_b, _ = create_org_with_admin("Org B", "b@example.com")

    with get_session_factory()() as session:
        category_a = Category(organization_id=org_a, name="Category A", color="#8B5CF6")
        category_b = Category(organization_id=org_b, name="Category B", color="#8B5CF6")
        session.add_all([category_a, category_b])
        session.flush()
        category_a_id = category_a.id
        category_b_id = category_b.id
        first = _product(org_a, category_a_id, sku="SKU-001", barcode="1234567890")
        session.add(first)
        session.commit()

    with get_session_factory()() as session:
        session.add(_product(org_a, category_a_id, sku="sku-001"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        session.add(_product(org_a, category_a_id, sku="SKU-002", barcode="1234567890"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        session.add_all(
            [
                _product(org_a, category_a_id, sku="SKU-003", barcode=None),
                _product(org_a, category_a_id, sku="SKU-004", barcode=None),
                _product(org_b, category_b_id, sku="sku-001", barcode="1234567890"),
            ]
        )
        session.commit()

    with get_session_factory()() as session:
        count = len(session.scalars(select(Product)).all())
        assert count == 4


def test_stock_movement_constraints_and_immutability():
    org_id, user_id = create_org_with_admin("Org A", "a@example.com")

    with get_session_factory()() as session:
        category = Category(organization_id=org_id, name="Category", color="#8B5CF6")
        supplier = Supplier(organization_id=org_id, company_name="Supplier")
        session.add_all([category, supplier])
        session.flush()
        product = _product(org_id, category.id, sku="SKU-001", quantity=50)
        session.add(product)
        session.flush()
        category_id = category.id
        supplier_id = supplier.id
        product_id = product.id

        movement = StockMovement(
            organization_id=org_id,
            product_id=product_id,
            movement_type="in",
            quantity=20,
            previous_quantity=50,
            new_quantity=70,
            reason="Purchase",
            supplier_id=supplier_id,
            created_by_id=user_id,
        )
        session.add(movement)
        session.commit()
        movement_id = movement.id

    invalid_movements = [
        # Inconsistent arithmetic for stock in.
        dict(
            movement_type="in",
            quantity=20,
            previous_quantity=50,
            new_quantity=60,
            reason="Bad math",
            supplier_id=supplier_id,
        ),
        # Supplier snapshot is only allowed for stock in.
        dict(
            movement_type="out",
            quantity=5,
            previous_quantity=50,
            new_quantity=45,
            reason="Sale",
            supplier_id=supplier_id,
        ),
        # Negative resulting balance.
        dict(
            movement_type="out",
            quantity=60,
            previous_quantity=50,
            new_quantity=-10,
            reason="Oversell",
            supplier_id=None,
        ),
        # Adjustment must actually change the balance.
        dict(
            movement_type="adjustment",
            quantity=0,
            previous_quantity=50,
            new_quantity=50,
            reason="No change",
            supplier_id=None,
        ),
    ]

    for payload in invalid_movements:
        with get_session_factory()() as session:
            session.add(
                StockMovement(
                    organization_id=org_id,
                    product_id=product_id,
                    created_by_id=user_id,
                    **payload,
                )
            )
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

    with get_session_factory()() as session:
        with pytest.raises(IntegrityError):
            session.execute(
                update(StockMovement)
                .where(StockMovement.id == movement_id)
                .values(reason="Tampered")
            )
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        with pytest.raises(IntegrityError):
            session.execute(delete(StockMovement).where(StockMovement.id == movement_id))
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        stored = session.get(StockMovement, movement_id)
        assert stored is not None
        assert stored.reason == "Purchase"
        assert stored.previous_quantity == 50
        assert stored.new_quantity == 70
        assert session.get(Category, category_id) is not None


def test_category_color_product_checks_and_membership_role():
    org_id, _ = create_org_with_admin("Org A", "a@example.com")

    with get_session_factory()() as session:
        session.add(Category(organization_id=org_id, name="Bad Color", color="purple"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        category = Category(organization_id=org_id, name="Valid Category", color="#8b5cf6")
        session.add(category)
        session.flush()
        category_id = category.id
        session.commit()

    with get_session_factory()() as session:
        session.add(_product(org_id, category_id, sku="NEG-QTY", quantity=-1))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        session.add(_product(org_id, category_id, sku="EMPTY-BARCODE", barcode=""))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    with get_session_factory()() as session:
        user = User(
            email="role-test@example.com",
            password_hash="not-used-in-this-test",
            full_name="Role Test",
        )
        session.add(user)
        session.flush()
        session.add(Membership(organization_id=org_id, user_id=user.id, role="owner"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()
