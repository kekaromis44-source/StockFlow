from __future__ import annotations

from datetime import UTC, datetime

from app.models import Role

from tests.helpers import (
    VIEWER_PASSWORD,
    add_user_to_org,
    auth_headers,
    create_category,
    create_product,
    login,
    post_movement,
    setup_admin,
)


def test_alerts_summary_list_filters_and_archiving(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    category_a = create_category(client, token, "Category A")
    category_b = create_category(client, token, "Category B")

    create_product(client, token, category_a["id"], sku="IN-1", initial_quantity=10, min_stock=5)
    create_product(client, token, category_a["id"], sku="LOW-1", initial_quantity=4, min_stock=5)
    create_product(client, token, category_a["id"], sku="OUT-1", initial_quantity=0, min_stock=2)
    create_product(client, token, category_b["id"], sku="THR-1", initial_quantity=5, min_stock=5)
    archived_source = create_product(
        client, token, category_b["id"], sku="ARCH-1", initial_quantity=0, min_stock=1
    )
    archived = client.delete(
        f"/api/v1/products/{archived_source['id']}",
        headers=headers,
    )
    assert archived.status_code == 200

    summary = client.get("/api/v1/alerts/summary", headers=headers)
    assert summary.status_code == 200
    assert summary.json() == {"low_stock": 2, "out_of_stock": 1, "total": 3}

    listed = client.get("/api/v1/alerts", headers=headers)
    assert listed.status_code == 200
    body = listed.json()
    assert body["total"] == 3
    assert [item["sku"] for item in body["items"]] == ["OUT-1", "LOW-1", "THR-1"]
    assert [item["status"] for item in body["items"]] == [
        "out_of_stock",
        "low_stock",
        "low_stock",
    ]
    assert all(item["sku"] != "ARCH-1" for item in body["items"])

    low_only = client.get("/api/v1/alerts?status=low_stock", headers=headers).json()
    assert low_only["total"] == 2
    assert {item["sku"] for item in low_only["items"]} == {"LOW-1", "THR-1"}

    out_only = client.get("/api/v1/alerts?status=out_of_stock", headers=headers).json()
    assert out_only["total"] == 1
    assert out_only["items"][0]["sku"] == "OUT-1"

    by_category = client.get(
        f"/api/v1/alerts?category_id={category_a['id']}",
        headers=headers,
    ).json()
    assert by_category["total"] == 2
    assert {item["sku"] for item in by_category["items"]} == {"LOW-1", "OUT-1"}

    search = client.get("/api/v1/alerts?q=threshold", headers=headers)
    assert search.json()["total"] == 0
    search_sku = client.get("/api/v1/alerts?q=THR", headers=headers).json()
    assert search_sku["total"] == 1
    assert search_sku["items"][0]["sku"] == "THR-1"

    sorted_by_quantity = client.get(
        "/api/v1/alerts?sort_by=quantity&sort_order=asc",
        headers=headers,
    ).json()
    assert [item["sku"] for item in sorted_by_quantity["items"]] == [
        "OUT-1",
        "LOW-1",
        "THR-1",
    ]

    paged = client.get("/api/v1/alerts?page=1&page_size=1", headers=headers).json()
    assert paged["total"] == 3
    assert paged["pages"] == 3
    assert len(paged["items"]) == 1

    assert client.get("/api/v1/alerts?status=in_stock", headers=headers).status_code == 422
    assert client.get("/api/v1/alerts?sort_by=unknown", headers=headers).status_code == 422

    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]
    assert (
        viewer_client.get("/api/v1/alerts", headers=auth_headers(viewer_token)).status_code == 200
    )
    assert (
        viewer_client.get(
            "/api/v1/alerts/summary",
            headers=auth_headers(viewer_token),
        ).status_code
        == 200
    )


def test_dashboard_kpis_charts_and_recent(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    alpha = create_category(client, token, "Alpha")
    beta = create_category(client, token, "Beta")

    p1 = create_product(
        client,
        token,
        alpha["id"],
        sku="DASH-1",
        name="P1",
        initial_quantity=10,
        min_stock=5,
        cost_price="10.00",
    )
    p2 = create_product(
        client,
        token,
        alpha["id"],
        sku="DASH-2",
        name="P2",
        initial_quantity=4,
        min_stock=5,
        cost_price="5.00",
    )
    create_product(
        client,
        token,
        alpha["id"],
        sku="DASH-3",
        name="P3",
        initial_quantity=0,
        min_stock=2,
        cost_price="7.00",
    )
    create_product(
        client,
        token,
        beta["id"],
        sku="DASH-4",
        name="P4",
        initial_quantity=20,
        min_stock=0,
        cost_price="2.00",
    )

    stock_in = post_movement(
        client,
        token,
        movement_type="in",
        product_id=p1["id"],
        quantity=5,
        reason="Restock",
    )
    assert stock_in.status_code == 201
    stock_out = post_movement(
        client,
        token,
        movement_type="out",
        product_id=p1["id"],
        quantity=2,
        reason="Sale",
    )
    assert stock_out.status_code == 201
    adjustment = post_movement(
        client,
        token,
        movement_type="adjustment",
        product_id=p2["id"],
        new_quantity=5,
        reason="Stock count",
    )
    assert adjustment.status_code == 201

    response = client.get("/api/v1/dashboard", headers=headers)
    assert response.status_code == 200, response.text
    dashboard = response.json()

    kpis = dashboard["kpis"]
    assert kpis["total_products"] == 4
    assert kpis["total_stock_value"] == "195.00"
    assert kpis["low_stock_items"] == 1
    assert kpis["out_of_stock"] == 1
    assert kpis["total_categories"] == 2

    charts = dashboard["charts"]
    assert len(charts["movement_overview"]) == 30
    assert len(charts["stock_in_vs_out"]) == 30
    today = datetime.now(UTC).date().isoformat()
    today_overview = charts["movement_overview"][-1]
    today_flow = charts["stock_in_vs_out"][-1]
    assert today_overview == {
        "date": today,
        "in_count": 4,
        "out_count": 1,
        "adjustment_count": 1,
    }
    assert today_flow == {
        "date": today,
        "in_quantity": 39,
        "out_quantity": 2,
    }
    assert all(
        point["in_count"] == 0 and point["out_count"] == 0 and point["adjustment_count"] == 0
        for point in charts["movement_overview"][:-1]
    )

    by_value = charts["inventory_value_by_category"]
    assert [
        (item["category_name"], item["product_count"], item["stock_value"]) for item in by_value
    ] == [
        ("Alpha", 3, "155.00"),
        ("Beta", 1, "40.00"),
    ]
    by_products = charts["products_by_category"]
    assert [(item["category_name"], item["product_count"]) for item in by_products] == [
        ("Alpha", 3),
        ("Beta", 1),
    ]

    recent = dashboard["recent_transactions"]
    assert len(recent) == 6
    assert recent[0]["movement_type"] == "adjustment"
    assert [item["movement_type"] for item in recent[:3]] == ["adjustment", "out", "in"]

    low_stock = dashboard["low_stock_products"]
    assert [item["sku"] for item in low_stock] == ["DASH-3", "DASH-2"]
    assert [item["status"] for item in low_stock] == ["out_of_stock", "low_stock"]

    recently_added = dashboard["recently_added_products"]
    assert len(recently_added) == 4
    assert {item["sku"] for item in recently_added} == {
        "DASH-1",
        "DASH-2",
        "DASH-3",
        "DASH-4",
    }

    seven_days = client.get("/api/v1/dashboard?days=7", headers=headers).json()
    assert len(seven_days["charts"]["movement_overview"]) == 7
    assert len(seven_days["charts"]["stock_in_vs_out"]) == 7
    assert seven_days["charts"]["movement_overview"][-1]["in_count"] == 4

    assert client.get("/api/v1/dashboard?days=6", headers=headers).status_code == 422
    assert client.get("/api/v1/dashboard?days=91", headers=headers).status_code == 422

    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]
    assert (
        viewer_client.get("/api/v1/dashboard", headers=auth_headers(viewer_token)).status_code
        == 200
    )
    assert viewer_client.get("/api/v1/dashboard").status_code == 401
