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
    login,
    setup_admin,
)


def _by_name(items: list[dict], name: str) -> dict:
    return next(item for item in items if item["name"] == name)


def test_category_crud_stats_and_permissions(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    admin_token = admin["access_token"]

    electronics = create_category(client, admin_token, "Electronics", "#8B5CF6")
    assert electronics["product_count"] == 0
    assert electronics["total_stock_value"] == "0.00"

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    manager_client = new_client()
    manager_token = login(manager_client, "manager@example.com", MANAGER_PASSWORD)["access_token"]
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]

    office = create_category(client, manager_token, "Office", "#22C55E")

    denied = client.post(
        "/api/v1/categories",
        headers=auth_headers(viewer_token),
        json={"name": "Forbidden", "color": "#EF4444"},
    )
    assert denied.status_code == 403
    assert client.get("/api/v1/categories", headers=auth_headers(viewer_token)).status_code == 200

    create_product(
        client,
        admin_token,
        electronics["id"],
        sku="EL-001",
        name="Laptop",
        initial_quantity=10,
        cost_price="10.00",
    )
    create_product(
        client,
        admin_token,
        electronics["id"],
        sku="EL-002",
        name="Mouse",
        initial_quantity=2,
        cost_price="10.00",
    )
    create_product(
        client,
        admin_token,
        office["id"],
        sku="OF-001",
        name="Paper",
        initial_quantity=4,
        cost_price="5.00",
    )

    listed = client.get("/api/v1/categories", headers=auth_headers(admin_token))
    assert listed.status_code == 200
    body = listed.json()
    assert body["total"] == 2
    electronics_row = _by_name(body["items"], "Electronics")
    office_row = _by_name(body["items"], "Office")
    assert electronics_row["product_count"] == 2
    assert electronics_row["total_stock_value"] == "120.00"
    assert office_row["product_count"] == 1
    assert office_row["total_stock_value"] == "20.00"

    desc = client.get(
        "/api/v1/categories?sort_by=total_stock_value&sort_order=desc",
        headers=auth_headers(admin_token),
    ).json()
    assert [item["name"] for item in desc["items"]] == ["Electronics", "Office"]

    asc = client.get(
        "/api/v1/categories?sort_by=product_count&sort_order=desc",
        headers=auth_headers(admin_token),
    ).json()
    assert asc["items"][0]["name"] == "Electronics"

    search = client.get(
        "/api/v1/categories?q=elec",
        headers=auth_headers(admin_token),
    ).json()
    assert search["total"] == 1
    assert search["items"][0]["name"] == "Electronics"

    updated = client.patch(
        f"/api/v1/categories/{office['id']}",
        headers=auth_headers(manager_token),
        json={"name": "Office Supplies", "color": "#3B82F6"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Office Supplies"
    assert updated.json()["color"] == "#3B82F6"

    viewer_patch = client.patch(
        f"/api/v1/categories/{office['id']}",
        headers=auth_headers(viewer_token),
        json={"color": "#000000"},
    )
    assert viewer_patch.status_code == 403

    duplicate = client.post(
        "/api/v1/categories",
        headers=auth_headers(admin_token),
        json={"name": "electronics"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "category_name_taken"

    update_duplicate = client.patch(
        f"/api/v1/categories/{office['id']}",
        headers=auth_headers(admin_token),
        json={"name": "ELECTRONICS"},
    )
    assert update_duplicate.status_code == 409

    in_use = client.delete(
        f"/api/v1/categories/{electronics['id']}",
        headers=auth_headers(admin_token),
    )
    assert in_use.status_code == 409
    assert in_use.json()["error"]["code"] == "category_in_use"
    assert in_use.json()["error"]["details"]["product_count"] == 2

    viewer_delete = client.delete(
        f"/api/v1/categories/{office['id']}",
        headers=auth_headers(viewer_token),
    )
    assert viewer_delete.status_code == 403

    temporary = create_category(client, admin_token, "Temporary", "#F59E0B")
    deleted = client.delete(
        f"/api/v1/categories/{temporary['id']}",
        headers=auth_headers(admin_token),
    )
    assert deleted.status_code == 204
    missing = client.get(
        f"/api/v1/categories/{temporary['id']}",
        headers=auth_headers(admin_token),
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "category_not_found"

    other_client = new_client()
    other_org_id, _ = create_org_with_admin("Other Org", "other-admin@example.com")
    other_token = login(other_client, "other-admin@example.com", ADMIN_PASSWORD)["access_token"]
    assert other_org_id
    assert (
        other_client.get(
            f"/api/v1/categories/{electronics['id']}",
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )
    assert (
        other_client.delete(
            f"/api/v1/categories/{electronics['id']}",
            headers=auth_headers(other_token),
        ).status_code
        == 404
    )
    same_name_other_org = other_client.post(
        "/api/v1/categories",
        headers=auth_headers(other_token),
        json={"name": "Electronics", "color": "#8B5CF6"},
    )
    assert same_name_other_org.status_code == 201


def test_category_delete_blocked_by_archived_product(client):
    admin = setup_admin(client)
    token = admin["access_token"]
    category = create_category(client, token, "Archived Stuff")
    product = create_product(client, token, category["id"], sku="ARC-001", initial_quantity=0)

    archived = client.delete(
        f"/api/v1/products/{product['id']}",
        headers=auth_headers(token),
    )
    assert archived.status_code == 200

    blocked = client.delete(
        f"/api/v1/categories/{category['id']}",
        headers=auth_headers(token),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "category_in_use"
    assert blocked.json()["error"]["details"]["product_count"] == 1


def test_category_validation(client):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)

    assert (
        client.post("/api/v1/categories", headers=headers, json={"name": "  "}).status_code == 422
    )
    assert (
        client.post(
            "/api/v1/categories",
            headers=headers,
            json={"name": "Bad Color", "color": "purple"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/categories",
            headers=headers,
            json={"name": "Extra", "unexpected": True},
        ).status_code
        == 422
    )

    category = create_category(client, token, "Valid")
    assert (
        client.patch(
            f"/api/v1/categories/{category['id']}",
            headers=headers,
            json={"name": None},
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/v1/categories?sort_by=unknown",
            headers=headers,
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/v1/categories?page_size=101",
            headers=headers,
        ).status_code
        == 422
    )
