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


def _skus(items: list[dict]) -> list[str]:
    return [item["sku"] for item in items]


def test_product_create_update_and_initial_stock(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)
    category = create_category(client, token, "Electronics")
    supplier = create_supplier(client, token, "Acme Supply")

    product = create_product(
        client,
        token,
        category["id"],
        sku="SKU-001",
        name="Wireless Mouse",
        initial_quantity=10,
        min_stock=5,
        cost_price="10.00",
        selling_price="15.00",
        supplier_id=supplier["id"],
        barcode="123456",
        description="Ergonomic mouse",
    )
    assert product["quantity"] == 10
    assert product["status"] == "in_stock"
    assert product["total_value"] == "100.00"
    assert product["cost_price"] == "10.00"
    assert product["category"]["id"] == category["id"]
    assert product["supplier"]["id"] == supplier["id"]

    movements = client.get(
        f"/api/v1/stock-movements?product_id={product['id']}",
        headers=headers,
    )
    assert movements.status_code == 200
    movement_body = movements.json()
    assert movement_body["total"] == 1
    initial = movement_body["items"][0]
    assert initial["movement_type"] == "in"
    assert initial["quantity"] == 10
    assert initial["previous_quantity"] == 0
    assert initial["new_quantity"] == 10
    assert initial["reason"] == "Initial stock"
    assert initial["supplier"]["id"] == supplier["id"]
    assert initial["created_by"]["id"] == admin["user"]["id"]

    empty = create_product(client, token, category["id"], sku="SKU-002", min_stock=5)
    assert empty["quantity"] == 0
    assert empty["status"] == "out_of_stock"
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={empty['id']}",
            headers=headers,
        ).json()["total"]
        == 0
    )

    low = create_product(
        client,
        token,
        category["id"],
        sku="SKU-003",
        initial_quantity=3,
        min_stock=5,
    )
    assert low["status"] == "low_stock"

    at_threshold = create_product(
        client,
        token,
        category["id"],
        sku="SKU-004",
        initial_quantity=5,
        min_stock=5,
    )
    assert at_threshold["status"] == "low_stock"

    updated = client.patch(
        f"/api/v1/products/{product['id']}",
        headers=headers,
        json={
            "name": "Wireless Mouse Pro",
            "cost_price": "12.50",
            "selling_price": "20.00",
            "min_stock": 4,
            "supplier_id": None,
            "barcode": "",
            "description": "",
        },
    )
    assert updated.status_code == 200, updated.text
    updated_body = updated.json()
    assert updated_body["name"] == "Wireless Mouse Pro"
    assert updated_body["quantity"] == 10
    assert updated_body["cost_price"] == "12.50"
    assert updated_body["selling_price"] == "20.00"
    assert updated_body["total_value"] == "125.00"
    assert updated_body["min_stock"] == 4
    assert updated_body["status"] == "in_stock"
    assert updated_body["supplier"] is None
    assert updated_body["barcode"] is None
    assert updated_body["description"] is None

    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product['id']}",
            headers=headers,
        ).json()["total"]
        == 1
    )

    for payload in (
        {"quantity": 999},
        {"initial_quantity": 999},
        {"name": None},
        {"sku": None},
        {"category_id": None},
        {"min_stock": None},
        {"cost_price": None},
    ):
        response = client.patch(
            f"/api/v1/products/{product['id']}",
            headers=headers,
            json=payload,
        )
        assert response.status_code == 422, payload

    no_op = client.patch(
        f"/api/v1/products/{product['id']}",
        headers=headers,
        json={},
    )
    assert no_op.status_code == 200
    assert no_op.json()["name"] == "Wireless Mouse Pro"

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    manager_client = new_client()
    manager_token = login(manager_client, "manager@example.com", MANAGER_PASSWORD)["access_token"]
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]

    viewer_create = client.post(
        "/api/v1/products",
        headers=auth_headers(viewer_token),
        json={
            "name": "Forbidden",
            "sku": "NO-001",
            "category_id": category["id"],
        },
    )
    assert viewer_create.status_code == 403
    assert (
        client.patch(
            f"/api/v1/products/{product['id']}",
            headers=auth_headers(viewer_token),
            json={"min_stock": 1},
        ).status_code
        == 403
    )
    manager_update = client.patch(
        f"/api/v1/products/{product['id']}",
        headers=auth_headers(manager_token),
        json={"min_stock": 3},
    )
    assert manager_update.status_code == 200
    assert manager_update.json()["min_stock"] == 3
    assert client.get("/api/v1/products", headers=auth_headers(viewer_token)).status_code == 200


def test_product_uniqueness_search_filters_sorting_and_tenancy(client, new_client):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)
    cat1 = create_category(client, token, "Peripherals")
    cat2 = create_category(client, token, "Accessories")
    sup1 = create_supplier(client, token, "Supplier One")
    sup2 = create_supplier(client, token, "Supplier Two")

    p1 = create_product(
        client,
        token,
        cat1["id"],
        sku="WM-001",
        name="Wireless Mouse",
        barcode="111",
        supplier_id=sup1["id"],
        initial_quantity=10,
        min_stock=5,
        cost_price="10.00",
    )
    p2 = create_product(
        client,
        token,
        cat1["id"],
        sku="MK-002",
        name="Mechanical Keyboard",
        barcode="222",
        supplier_id=sup2["id"],
        initial_quantity=4,
        min_stock=5,
        cost_price="20.00",
    )
    p3 = create_product(
        client,
        token,
        cat2["id"],
        sku="UH-003",
        name="USB Hub",
        barcode="333",
        supplier_id=sup2["id"],
        initial_quantity=0,
        min_stock=1,
        cost_price="5.00",
    )

    duplicate_sku = client.post(
        "/api/v1/products",
        headers=headers,
        json={"name": "Duplicate", "sku": "wm-001", "category_id": cat1["id"]},
    )
    assert duplicate_sku.status_code == 409
    assert duplicate_sku.json()["error"]["code"] == "sku_taken"

    duplicate_barcode = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "name": "Duplicate Barcode",
            "sku": "DUP-BC",
            "barcode": "111",
            "category_id": cat1["id"],
        },
    )
    assert duplicate_barcode.status_code == 409
    assert duplicate_barcode.json()["error"]["code"] == "barcode_taken"

    forbidden_quantity_field = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "name": "Direct Quantity",
            "sku": "DIRECT-1",
            "category_id": cat1["id"],
            "quantity": 10,
        },
    )
    assert forbidden_quantity_field.status_code == 422

    def skus_for(query: str) -> list[str]:
        response = client.get(f"/api/v1/products?{query}", headers=headers)
        assert response.status_code == 200, response.text
        return _skus(response.json()["items"])

    assert skus_for("q=mouse") == ["WM-001"]
    assert skus_for("q=MK-002") == ["MK-002"]
    assert skus_for("q=222") == ["MK-002"]
    assert skus_for(f"category_id={cat1['id']}") == ["MK-002", "WM-001"]
    assert skus_for(f"supplier_id={sup2['id']}") == ["MK-002", "UH-003"]
    assert skus_for("status=in_stock") == ["WM-001"]
    assert skus_for("status=low_stock") == ["MK-002"]
    assert skus_for("status=out_of_stock") == ["UH-003"]
    assert skus_for("status=low_stock&category_id=" + cat2["id"]) == []

    assert skus_for("sort_by=quantity&sort_order=desc") == ["WM-001", "MK-002", "UH-003"]
    assert skus_for("sort_by=total_value&sort_order=desc") == [
        "WM-001",
        "MK-002",
        "UH-003",
    ]
    assert skus_for("sort_by=status&sort_order=asc") == ["UH-003", "MK-002", "WM-001"]
    assert skus_for("sort_by=name&sort_order=desc") == ["WM-001", "UH-003", "MK-002"]

    first_page = client.get("/api/v1/products?page=1&page_size=2", headers=headers).json()
    assert first_page["total"] == 3
    assert first_page["pages"] == 2
    assert len(first_page["items"]) == 2
    second_page = client.get("/api/v1/products?page=2&page_size=2", headers=headers).json()
    assert len(second_page["items"]) == 1

    assert client.get("/api/v1/products?sort_by=unknown", headers=headers).status_code == 422
    assert client.get("/api/v1/products?page_size=101", headers=headers).status_code == 422
    assert client.get("/api/v1/products?status=broken", headers=headers).status_code == 422

    other_client = new_client()
    other_org_id, _ = create_org_with_admin("Other Org", "other-admin@example.com")
    other_token = login(other_client, "other-admin@example.com", ADMIN_PASSWORD)["access_token"]
    other_headers = auth_headers(other_token)
    other_category = create_category(other_client, other_token, "Peripherals")
    other_supplier = create_supplier(other_client, other_token, "Supplier One")

    same_sku_other_org = create_product(
        other_client,
        other_token,
        other_category["id"],
        sku="WM-001",
        name="Same SKU Other Org",
        initial_quantity=1,
    )
    assert same_sku_other_org["quantity"] == 1
    assert same_sku_other_org["supplier"] is None
    assert other_supplier["company_name"] == "Supplier One"

    assert (
        other_client.get(
            f"/api/v1/products/{p1['id']}",
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        other_client.patch(
            f"/api/v1/products/{p1['id']}",
            headers=other_headers,
            json={"name": "Hacked"},
        ).status_code
        == 404
    )
    assert (
        other_client.delete(
            f"/api/v1/products/{p1['id']}",
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        post_movement(
            other_client,
            other_token,
            movement_type="in",
            product_id=p1["id"],
            quantity=1,
            reason="Cross-tenant",
        ).status_code
        == 404
    )

    other_list = other_client.get("/api/v1/products", headers=other_headers).json()
    assert other_list["total"] == 1
    assert other_list["items"][0]["sku"] == "WM-001"

    cross_create = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "name": "Cross Category",
            "sku": "CROSS-1",
            "category_id": other_category["id"],
        },
    )
    assert cross_create.status_code == 400
    assert cross_create.json()["error"]["code"] == "invalid_category"

    cross_supplier = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "name": "Cross Supplier",
            "sku": "CROSS-2",
            "category_id": cat1["id"],
            "supplier_id": other_supplier["id"],
        },
    )
    assert cross_supplier.status_code == 400
    assert cross_supplier.json()["error"]["code"] == "invalid_supplier"

    assert p2["id"] and p3["id"] and other_org_id


def test_product_archive_restore_and_validation(client):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)
    category = create_category(client, token, "Category")
    product = create_product(
        client,
        token,
        category["id"],
        sku="ARC-001",
        initial_quantity=5,
        min_stock=1,
    )

    blocked = client.delete(f"/api/v1/products/{product['id']}", headers=headers)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "product_has_stock"
    assert blocked.json()["error"]["details"]["quantity"] == 5

    adjusted = post_movement(
        client,
        token,
        movement_type="adjustment",
        product_id=product["id"],
        new_quantity=0,
        reason="Stock count",
    )
    assert adjusted.status_code == 201, adjusted.text

    archived = client.delete(f"/api/v1/products/{product['id']}", headers=headers)
    assert archived.status_code == 200
    assert archived.json()["archived"] is True
    assert archived.json()["archived_at"]

    default_list = client.get("/api/v1/products", headers=headers).json()
    assert default_list["total"] == 0
    archived_list = client.get("/api/v1/products?include_archived=true", headers=headers).json()
    assert archived_list["total"] == 1
    assert archived_list["items"][0]["archived_at"] is not None

    archived_again = client.delete(f"/api/v1/products/{product['id']}", headers=headers)
    assert archived_again.status_code == 200

    alerts = client.get("/api/v1/alerts/summary", headers=headers).json()
    assert alerts["total"] == 0

    blocked_movement = post_movement(
        client,
        token,
        movement_type="in",
        product_id=product["id"],
        quantity=1,
        reason="Should fail",
    )
    assert blocked_movement.status_code == 409
    assert blocked_movement.json()["error"]["code"] == "product_archived"

    restored = client.post(f"/api/v1/products/{product['id']}/restore", headers=headers)
    assert restored.status_code == 200
    assert restored.json()["archived_at"] is None
    assert client.get("/api/v1/products", headers=headers).json()["total"] == 1

    alerts_after_restore = client.get("/api/v1/alerts/summary", headers=headers).json()
    assert alerts_after_restore["out_of_stock"] == 1

    invalid_payloads = [
        {"name": "Bad", "sku": "BAD-1", "category_id": category["id"], "initial_quantity": -1},
        {"name": "Bad", "sku": "BAD-2", "category_id": category["id"], "min_stock": -1},
        {"name": "Bad", "sku": "BAD-3", "category_id": category["id"], "cost_price": "-1.00"},
        {
            "name": "Bad",
            "sku": "BAD-4",
            "category_id": category["id"],
            "cost_price": "10.999",
        },
        {"name": "Bad", "sku": "BAD-5", "category_id": category["id"], "initial_quantity": 1.5},
        {"name": "", "sku": "BAD-6", "category_id": category["id"]},
        {"name": "Bad", "sku": "", "category_id": category["id"]},
        {"name": "Bad", "sku": "BAD-7"},
    ]
    for payload in invalid_payloads:
        response = client.post("/api/v1/products", headers=headers, json=payload)
        assert response.status_code == 422, payload

    missing_category = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "name": "Missing Category",
            "sku": "MISSING-CAT",
            "category_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert missing_category.status_code == 400
    assert missing_category.json()["error"]["code"] == "invalid_category"

    assert (
        client.delete(
            "/api/v1/products/00000000-0000-0000-0000-000000000000",
            headers=headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/products/00000000-0000-0000-0000-000000000000/restore",
            headers=headers,
        ).status_code
        == 404
    )
