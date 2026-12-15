from __future__ import annotations

from typing import Any
from uuid import UUID

from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models import Membership, Organization, Role, User
from fastapi.testclient import TestClient
from sqlalchemy import select

ADMIN_PASSWORD = "AdminPass123!"
MANAGER_PASSWORD = "ManagerPass123!"
VIEWER_PASSWORD = "ViewerPass123!"


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def setup_admin(
    client: TestClient,
    *,
    org_name: str = "Acme Inc",
    email: str = "admin@example.com",
    password: str = ADMIN_PASSWORD,
    full_name: str = "Admin User",
    currency: str = "USD",
    timezone: str = "UTC",
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/auth/setup",
        json={
            "organization_name": org_name,
            "currency": currency,
            "timezone": timezone,
            "full_name": full_name,
            "email": email,
            "password": password,
        },
    )
    assert response.status_code == 201, response.text
    data: dict[str, Any] = response.json()
    return data


def login(client: TestClient, email: str, password: str) -> dict[str, Any]:
    client.cookies.clear()
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def add_user_to_org(
    organization_id: UUID,
    email: str,
    password: str,
    role: Role = Role.VIEWER,
    *,
    full_name: str | None = None,
    is_active: bool = True,
) -> UUID:
    with get_session_factory()() as session:
        user = User(
            email=email.strip().lower(),
            password_hash=hash_password(password),
            full_name=full_name or email.split("@")[0].replace(".", " ").title(),
            is_active=is_active,
        )
        session.add(user)
        session.flush()
        session.add(
            Membership(
                organization_id=organization_id,
                user_id=user.id,
                role=role.value,
            )
        )
        session.commit()
        return user.id


def create_org_with_admin(
    org_name: str,
    email: str,
    password: str = ADMIN_PASSWORD,
    *,
    full_name: str = "Org Admin",
) -> tuple[UUID, UUID]:
    with get_session_factory()() as session:
        organization = Organization(name=org_name, currency="USD", timezone="UTC")
        session.add(organization)
        session.flush()
        organization_id = organization.id
        session.commit()
    user_id = add_user_to_org(
        organization_id,
        email,
        password,
        Role.ADMIN,
        full_name=full_name,
    )
    return organization_id, user_id


def create_category(
    client: TestClient,
    token: str,
    name: str = "Electronics",
    color: str = "#8B5CF6",
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/categories",
        headers=auth_headers(token),
        json={"name": name, "color": color},
    )
    assert response.status_code == 201, response.text
    data: dict[str, Any] = response.json()
    return data


def create_supplier(
    client: TestClient,
    token: str,
    company_name: str = "Acme Supply",
    **fields: Any,
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/suppliers",
        headers=auth_headers(token),
        json={"company_name": company_name, **fields},
    )
    assert response.status_code == 201, response.text
    data: dict[str, Any] = response.json()
    return data


def create_product(
    client: TestClient,
    token: str,
    category_id: str,
    *,
    sku: str = "SKU-001",
    name: str = "Widget",
    initial_quantity: int = 0,
    min_stock: int = 0,
    cost_price: str = "10.00",
    selling_price: str = "15.00",
    supplier_id: str | None = None,
    barcode: str | None = None,
    description: str | None = None,
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/products",
        headers=auth_headers(token),
        json={
            "name": name,
            "sku": sku,
            "barcode": barcode,
            "description": description,
            "category_id": category_id,
            "supplier_id": supplier_id,
            "initial_quantity": initial_quantity,
            "min_stock": min_stock,
            "cost_price": cost_price,
            "selling_price": selling_price,
        },
    )
    assert response.status_code == 201, response.text
    data: dict[str, Any] = response.json()
    return data


def post_movement(client: TestClient, token: str, **payload: Any):
    return client.post(
        "/api/v1/stock-movements",
        headers=auth_headers(token),
        json=payload,
    )


def get_user_id(email: str) -> UUID:
    with get_session_factory()() as session:
        user_id = session.scalar(select(User.id).where(User.email == email.lower()))
        assert user_id is not None
        return user_id


def get_org_id_for_user(email: str) -> UUID:
    with get_session_factory()() as session:
        org_id = session.scalar(
            select(Membership.organization_id)
            .join(User, User.id == Membership.user_id)
            .where(User.email == email.lower())
        )
        assert org_id is not None
        return org_id
