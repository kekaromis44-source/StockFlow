from __future__ import annotations

from app.models import Role

from tests.helpers import (
    ADMIN_PASSWORD,
    MANAGER_PASSWORD,
    VIEWER_PASSWORD,
    add_user_to_org,
    auth_headers,
    create_category,
    create_org_with_admin,
    create_product,
    create_supplier,
    login,
    post_movement,
    setup_admin,
)


def test_supplier_crud_stats_stock_ins_and_permissions(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    supplier = create_supplier(
        client,
        token,
        "Acme Supply",
        contact_person="Jane Doe",
        email="jane@acme.example",
        phone="+1-555-0100",
        address="1 Supply Way",
        notes="Primary vendor",
    )
    assert supplier["company_name"] == "Acme Supply"
    assert supplier["contact_person"] == "Jane Doe"
    assert supplier["email"] == "jane@acme.example"
    assert supplier["product_count"] == 0
    assert supplier["stock_in_count"] == 0
    assert supplier["total_stock_value"] == "0.00"

    category = create_category(client, token, "Electronics")
    product = create_product(
        client,
        token,
        category["id"],
        sku="SUP-001",
        name="Cable",
        initial_quantity=10,
        cost_price="10.00",
        supplier_id=supplier["id"],
    )

    stock_in = post_movement(
        client,
        token,
        movement_type="in",
        product_id=product["id"],
        quantity=5,
        reason="Purchase",
        notes="Restock",
    )
    assert stock_in.status_code == 201, stock_in.text

    listed = client.get("/api/v1/suppliers?q=acme", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["product_count"] == 1

    detail = client.get(f"/api/v1/suppliers/{supplier['id']}", headers=headers)
    assert detail.status_code == 200
    detail_body = detail.json()
    assert detail_body["product_count"] == 1
    assert detail_body["stock_in_count"] == 2
    assert detail_body["total_stock_value"] == "150.00"

    stock_ins = client.get(
        f"/api/v1/suppliers/{supplier['id']}/stock-ins",
        headers=headers,
    )
    assert stock_ins.status_code == 200
    assert stock_ins.json()["total"] == 2
    assert all(item["movement_type"] == "in" for item in stock_ins.json()["items"])
    assert all(item["supplier"]["id"] == supplier["id"] for item in stock_ins.json()["items"])
    assert stock_ins.json()["items"][0]["reason"] == "Purchase"

    updated = client.patch(
        f"/api/v1/suppliers/{supplier['id']}",
        headers=headers,
        json={
            "contact_person": "John Smith",
            "email": "",
            "phone": None,
            "notes": "Updated",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["contact_person"] == "John Smith"
    assert updated.json()["email"] is None
    assert updated.json()["phone"] is None
    assert updated.json()["notes"] == "Updated"

    second = create_supplier(client, token, "Beta Traders", email="sales@beta.example")
    duplicate_create = client.post(
        "/api/v1/suppliers",
        headers=headers,
        json={"company_name": "acme supply"},
    )
    assert duplicate_create.status_code == 409
    assert duplicate_create.json()["error"]["code"] == "supplier_name_taken"

    duplicate_update = client.patch(
        f"/api/v1/suppliers/{second['id']}",
        headers=headers,
        json={"company_name": "ACME SUPPLY"},
    )
    assert duplicate_update.status_code == 409

    delete_in_use = client.delete(f"/api/v1/suppliers/{supplier['id']}", headers=headers)
    assert delete_in_use.status_code == 409
    assert delete_in_use.json()["error"]["code"] == "supplier_in_use"
    assert delete_in_use.json()["error"]["details"]["product_count"] == 1
    assert delete_in_use.json()["error"]["details"]["movement_count"] == 2

    cleared = client.patch(
        f"/api/v1/products/{product['id']}",
        headers=headers,
        json={"supplier_id": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["supplier"] is None

    still_blocked = client.delete(f"/api/v1/suppliers/{supplier['id']}", headers=headers)
    assert still_blocked.status_code == 409
    assert still_blocked.json()["error"]["details"]["product_count"] == 0
    assert still_blocked.json()["error"]["details"]["movement_count"] == 2

    deleted = client.delete(f"/api/v1/suppliers/{second['id']}", headers=headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/suppliers/{second['id']}", headers=headers).status_code == 404

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    manager_client = new_client()
    manager_token = login(manager_client, "manager@example.com", MANAGER_PASSWORD)["access_token"]
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]

    manager_created = client.post(
        "/api/v1/suppliers",
        headers=auth_headers(manager_token),
        json={"company_name": "Manager Supply"},
    )
    assert manager_created.status_code == 201
    assert (
        client.post(
            "/api/v1/suppliers",
            headers=auth_headers(viewer_token),
            json={"company_name": "Viewer Supply"},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/suppliers", headers=auth_headers(viewer_token)).status_code == 200
    assert (
        client.delete(
            f"/api/v1/suppliers/{manager_created.json()['id']}",
            headers=auth_headers(viewer_token),
        ).status_code
        == 403
    )

    other_client = new_client()
    create_org_with_admin("Other Org", "other-admin@example.com")
    other_token = login(other_client, "other-admin@example.com", ADMIN_PASSWORD)["access_token"]
    assert (
        other_client.get(
            f"/api/v1/suppliers/{supplier['id']}",
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )
    assert (
        other_client.get(
            f"/api/v1/suppliers/{supplier['id']}/stock-ins",
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )
    assert (
        other_client.delete(
            f"/api/v1/suppliers/{supplier['id']}",
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )


def test_supplier_validation_and_list_sorting(client):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)
    category = create_category(client, token, "Category")

    first = create_supplier(client, token, "Zeta Supply")
    second = create_supplier(client, token, "Alpha Supply")
    office = create_category(client, token, "Office")
    create_product(
        client,
        token,
        office["id"],
        sku="ALPHA-001",
        supplier_id=second["id"],
        initial_quantity=1,
    )
    create_product(
        client,
        token,
        office["id"],
        sku="ALPHA-002",
        supplier_id=second["id"],
        initial_quantity=1,
    )
    create_product(
        client,
        token,
        category["id"],
        sku="ZETA-001",
        supplier_id=first["id"],
        initial_quantity=1,
    )
    assert first["company_name"] == "Zeta Supply"

    sorted_by_products = client.get(
        "/api/v1/suppliers?sort_by=product_count&sort_order=desc",
        headers=headers,
    )
    assert sorted_by_products.status_code == 200
    assert sorted_by_products.json()["items"][0]["company_name"] == "Alpha Supply"

    sorted_by_name = client.get(
        "/api/v1/suppliers?sort_by=company_name&sort_order=asc",
        headers=headers,
    )
    assert [item["company_name"] for item in sorted_by_name.json()["items"]] == [
        "Alpha Supply",
        "Zeta Supply",
    ]

    assert (
        client.post(
            "/api/v1/suppliers",
            headers=headers,
            json={"company_name": "Bad Email", "email": "not-an-email"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/suppliers",
            headers=headers,
            json={"company_name": "   "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/suppliers",
            headers=headers,
            json={"company_name": "Extra", "unknown": 1},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/suppliers/{first['id']}",
            headers=headers,
            json={"company_name": None},
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/v1/suppliers?sort_by=unknown",
            headers=headers,
        ).status_code
        == 422
    )
