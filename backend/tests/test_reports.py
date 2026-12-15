from __future__ import annotations

import csv
import io
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from app.models import Role, StockMovement

from tests.helpers import (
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


def _parse_csv(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))


def _viewer_token(client, new_client, organization_id: str) -> str:
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    viewer_client = new_client()
    return login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]


def test_inventory_report_totals_filters_exports_and_permissions(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    electronics = create_category(client, token, "Electronics", "#8B5CF6")
    office = create_category(client, token, "Office", "#22C55E")

    create_product(
        client,
        token,
        electronics["id"],
        sku="INV-1",
        name="Alpha Widget",
        initial_quantity=10,
        min_stock=2,
        cost_price="10.00",
        selling_price="15.00",
    )
    create_product(
        client,
        token,
        electronics["id"],
        sku="INV-2",
        name="Beta Widget",
        initial_quantity=4,
        min_stock=5,
        cost_price="5.00",
        selling_price="8.00",
    )
    create_product(
        client,
        token,
        office["id"],
        sku="INV-3",
        name="Gamma Gadget",
        initial_quantity=0,
        min_stock=1,
        cost_price="7.00",
        selling_price="9.00",
    )
    create_product(
        client,
        token,
        office["id"],
        sku="INV-4",
        name="=SUM(A1:A2)",
        initial_quantity=6,
        min_stock=0,
        cost_price="2.50",
        selling_price="4.00",
    )
    archived_source = create_product(
        client,
        token,
        office["id"],
        sku="INV-5",
        name="Archived Item",
        initial_quantity=0,
        min_stock=0,
        cost_price="3.00",
        selling_price="4.00",
    )
    archived = client.delete(
        f"/api/v1/products/{archived_source['id']}",
        headers=headers,
    )
    assert archived.status_code == 200

    response = client.get("/api/v1/reports/inventory", headers=headers)
    assert response.status_code == 200, response.text
    report = response.json()

    assert report["summary"] == {
        "total_products": 4,
        "total_units": 20,
        "total_cost_value": "135.00",
        "total_retail_value": "206.00",
        "potential_margin": "71.00",
        "low_stock_items": 1,
        "out_of_stock_items": 1,
        "category_count": 2,
    }
    assert [
        (
            item["category_name"],
            item["product_count"],
            item["total_units"],
            item["cost_value"],
            item["retail_value"],
        )
        for item in report["by_category"]
    ] == [
        ("Electronics", 2, 14, "120.00", "182.00"),
        ("Office", 2, 6, "15.00", "24.00"),
    ]
    assert [item["sku"] for item in report["most_stocked"]] == [
        "INV-1",
        "INV-4",
        "INV-2",
        "INV-3",
    ]
    assert [item["sku"] for item in report["lowest_stocked"]] == [
        "INV-3",
        "INV-2",
        "INV-4",
        "INV-1",
    ]
    assert [item["sku"] for item in report["items"]] == ["INV-1", "INV-2", "INV-4", "INV-3"]
    assert report["items"][0]["status"] == "in_stock"
    assert report["items"][1]["status"] == "low_stock"
    assert report["items"][3]["status"] == "out_of_stock"
    assert report["total"] == 4
    assert report["pages"] == 1

    filtered = client.get(
        f"/api/v1/reports/inventory?category_id={office['id']}",
        headers=headers,
    ).json()
    assert filtered["summary"]["total_products"] == 2
    assert filtered["summary"]["total_units"] == 6
    assert filtered["summary"]["total_cost_value"] == "15.00"
    assert filtered["summary"]["category_count"] == 1
    assert {item["sku"] for item in filtered["items"]} == {"INV-3", "INV-4"}

    searched = client.get("/api/v1/reports/inventory?q=beta", headers=headers).json()
    assert searched["summary"]["total_products"] == 1
    assert searched["summary"]["total_cost_value"] == "20.00"
    assert [item["sku"] for item in searched["items"]] == ["INV-2"]

    ascending = client.get(
        "/api/v1/reports/inventory?sort_by=quantity&sort_order=asc",
        headers=headers,
    ).json()
    assert [item["sku"] for item in ascending["items"]] == ["INV-3", "INV-2", "INV-4", "INV-1"]

    paged = client.get(
        "/api/v1/reports/inventory?sort_by=name&sort_order=asc&page=2&page_size=2",
        headers=headers,
    ).json()
    assert paged["total"] == 4
    assert paged["pages"] == 2
    assert paged["page"] == 2
    assert len(paged["items"]) == 2

    with_archived = client.get(
        "/api/v1/reports/inventory?include_archived=true",
        headers=headers,
    ).json()
    assert with_archived["summary"]["total_products"] == 5
    assert with_archived["total"] == 5

    assert client.get("/api/v1/reports/inventory?sort_by=unknown", headers=headers).status_code == 422
    assert client.get("/api/v1/reports/inventory").status_code == 401

    exported = client.get("/api/v1/reports/inventory/export", headers=headers)
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("text/csv")
    assert "inventory-report-" in exported.headers["content-disposition"]
    assert exported.text.startswith("\ufeff")
    rows = _parse_csv(exported.text)
    assert rows[0] == [
        "name",
        "sku",
        "barcode",
        "category",
        "quantity",
        "min_stock",
        "cost_price",
        "selling_price",
        "cost_value",
        "retail_value",
        "status",
        "archived_at",
    ]
    by_sku = {row[1]: row for row in rows[1:]}
    assert set(by_sku) == {"INV-1", "INV-2", "INV-3", "INV-4"}
    assert by_sku["INV-1"][0] == "Alpha Widget"
    assert by_sku["INV-1"][4:] == [
        "10",
        "2",
        "10.00",
        "15.00",
        "100.00",
        "150.00",
        "In Stock",
        "",
    ]
    assert by_sku["INV-4"][0] == "'=SUM(A1:A2)"
    assert by_sku["INV-3"][10] == "Out of Stock"

    filtered_export = client.get(
        f"/api/v1/reports/inventory/export?category_id={office['id']}",
        headers=headers,
    )
    filtered_rows = _parse_csv(filtered_export.text)
    assert {row[1] for row in filtered_rows[1:]} == {"INV-3", "INV-4"}

    viewer_token = _viewer_token(client, new_client, organization_id)
    viewer_headers = auth_headers(viewer_token)
    assert client.get("/api/v1/reports/inventory", headers=viewer_headers).status_code == 200
    assert (
        client.get("/api/v1/reports/inventory/export", headers=viewer_headers).status_code
        == 200
    )


def test_stock_flow_report_totals_filters_and_csv(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    electronics = create_category(client, token, "Electronics")
    office = create_category(client, token, "Office")
    supplier = create_supplier(client, token, "Flow Supply")

    electronics_product = create_product(
        client,
        token,
        electronics["id"],
        sku="FLOW-1",
        name="Flow One",
        initial_quantity=0,
        min_stock=0,
        cost_price="1.00",
        supplier_id=supplier["id"],
    )
    office_product = create_product(
        client,
        token,
        office["id"],
        sku="FLOW-2",
        name="Flow Two",
        initial_quantity=0,
        min_stock=0,
        cost_price="2.00",
    )

    assert (
        post_movement(
            client,
            token,
            movement_type="in",
            product_id=electronics_product["id"],
            quantity=10,
            reason="Restock",
        ).status_code
        == 201
    )
    assert (
        post_movement(
            client,
            token,
            movement_type="in",
            product_id=office_product["id"],
            quantity=5,
            reason="Restock",
        ).status_code
        == 201
    )
    assert (
        post_movement(
            client,
            token,
            movement_type="out",
            product_id=electronics_product["id"],
            quantity=3,
            reason="Sale",
        ).status_code
        == 201
    )
    assert (
        post_movement(
            client,
            token,
            movement_type="adjustment",
            product_id=office_product["id"],
            new_quantity=7,
            reason="Cycle count",
        ).status_code
        == 201
    )

    today = datetime.now(UTC).date()
    today_query = f"date_from={today.isoformat()}&date_to={today.isoformat()}&interval=day"
    response = client.get(f"/api/v1/reports/stock-flow?{today_query}", headers=headers)
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["date_from"] == today.isoformat()
    assert report["date_to"] == today.isoformat()
    assert report["interval"] == "day"
    assert report["summary"] == {
        "total_in_quantity": 15,
        "total_out_quantity": 3,
        "total_adjustment_delta": 2,
        "net_quantity": 14,
        "in_movements": 2,
        "out_movements": 1,
        "adjustment_movements": 1,
        "total_movements": 4,
    }
    assert report["series"] == [
        {
            "period": today.isoformat(),
            "stock_in": 15,
            "stock_out": 3,
            "adjustment_delta": 2,
            "net": 14,
            "in_movements": 2,
            "out_movements": 1,
            "adjustment_movements": 1,
        }
    ]
    assert [
        (row["category_name"], row["stock_in"], row["stock_out"], row["adjustment_delta"], row["net"])
        for row in report["by_category"]
    ] == [
        ("Electronics", 10, 3, 0, 7),
        ("Office", 5, 0, 2, 7),
    ]

    category_filtered = client.get(
        f"/api/v1/reports/stock-flow?{today_query}&category_id={electronics['id']}",
        headers=headers,
    ).json()
    assert category_filtered["summary"]["total_in_quantity"] == 10
    assert category_filtered["summary"]["total_out_quantity"] == 3
    assert category_filtered["summary"]["net_quantity"] == 7
    assert category_filtered["summary"]["total_movements"] == 2

    product_filtered = client.get(
        f"/api/v1/reports/stock-flow?{today_query}&product_id={office_product['id']}",
        headers=headers,
    ).json()
    assert product_filtered["summary"]["total_in_quantity"] == 5
    assert product_filtered["summary"]["total_out_quantity"] == 0
    assert product_filtered["summary"]["total_adjustment_delta"] == 2
    assert product_filtered["summary"]["net_quantity"] == 7
    assert product_filtered["summary"]["total_movements"] == 2

    default_report = client.get("/api/v1/reports/stock-flow", headers=headers).json()
    assert len(default_report["series"]) == 30
    assert default_report["series"][-1]["period"] == today.isoformat()
    assert default_report["series"][0]["period"] == (
        today - timedelta(days=29)
    ).isoformat()

    weekly = client.get(
        f"/api/v1/reports/stock-flow?date_from={(today - timedelta(days=20)).isoformat()}"
        f"&date_to={today.isoformat()}&interval=week",
        headers=headers,
    ).json()
    assert weekly["interval"] == "week"
    assert 3 <= len(weekly["series"]) <= 4
    assert all(date.fromisoformat(point["period"]).weekday() == 0 for point in weekly["series"])

    monthly = client.get(
        f"/api/v1/reports/stock-flow?date_from={(today - timedelta(days=60)).isoformat()}"
        f"&date_to={today.isoformat()}&interval=month",
        headers=headers,
    ).json()
    assert all(point["period"].endswith("-01") for point in monthly["series"])

    invalid = client.get(
        f"/api/v1/reports/stock-flow?date_from={today.isoformat()}"
        f"&date_to={(today - timedelta(days=1)).isoformat()}",
        headers=headers,
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "invalid_date_range"

    too_large = client.get(
        f"/api/v1/reports/stock-flow?date_from={(today - timedelta(days=400)).isoformat()}"
        f"&date_to={today.isoformat()}&interval=day",
        headers=headers,
    )
    assert too_large.status_code == 400
    assert too_large.json()["error"]["code"] == "range_too_large"

    exported = client.get(
        f"/api/v1/reports/stock-flow/export?{today_query}",
        headers=headers,
    )
    assert exported.status_code == 200
    assert exported.text.startswith("\ufeff")
    assert "stock-flow-report-" in exported.headers["content-disposition"]
    rows = _parse_csv(exported.text)
    assert rows[0] == [
        "period",
        "stock_in_quantity",
        "stock_out_quantity",
        "adjustment_delta",
        "net_quantity",
        "in_movements",
        "out_movements",
        "adjustment_movements",
    ]
    assert rows[1] == [today.isoformat(), "15", "3", "2", "14", "2", "1", "1"]

    assert client.get("/api/v1/reports/stock-flow").status_code == 401
    viewer_token = _viewer_token(client, new_client, organization_id)
    viewer_headers = auth_headers(viewer_token)
    assert (
        client.get(
            "/api/v1/reports/stock-flow",
            headers=viewer_headers,
        ).status_code
        == 200
    )
    viewer_export = client.get(
        f"/api/v1/reports/stock-flow/export?{today_query}",
        headers=viewer_headers,
    )
    assert viewer_export.status_code == 200
    assert viewer_export.headers["content-type"].startswith("text/csv")


def test_movements_report_summary_filters_and_csv(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    electronics = create_category(client, token, "Electronics")
    office = create_category(client, token, "Office")
    first = create_product(
        client,
        token,
        electronics["id"],
        sku="MOVE-1",
        name="=HYPERLINK(\"http://example.com\")",
        initial_quantity=0,
    )
    second = create_product(
        client,
        token,
        office["id"],
        sku="MOVE-2",
        name="Second Product",
        initial_quantity=0,
    )

    for payload in (
        {
            "movement_type": "in",
            "product_id": first["id"],
            "quantity": 10,
            "reason": "Restock",
        },
        {
            "movement_type": "in",
            "product_id": second["id"],
            "quantity": 5,
            "reason": "Restock",
        },
        {
            "movement_type": "out",
            "product_id": first["id"],
            "quantity": 3,
            "reason": "=cmd|' /C calc'!A0",
        },
        {
            "movement_type": "adjustment",
            "product_id": second["id"],
            "new_quantity": 7,
            "reason": "Cycle count",
        },
    ):
        response = post_movement(client, token, **payload)
        assert response.status_code == 201, response.text

    response = client.get("/api/v1/reports/movements", headers=headers)
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["summary"] == {
        "total_movements": 4,
        "total_in_quantity": 15,
        "total_out_quantity": 3,
        "total_adjustment_delta": 2,
        "net_quantity": 14,
    }
    assert report["total"] == 4
    assert [item["movement_type"] for item in report["items"]] == [
        "adjustment",
        "out",
        "in",
        "in",
    ]

    out_only = client.get("/api/v1/reports/movements?movement_type=out", headers=headers).json()
    assert out_only["summary"] == {
        "total_movements": 1,
        "total_in_quantity": 0,
        "total_out_quantity": 3,
        "total_adjustment_delta": 0,
        "net_quantity": -3,
    }
    assert out_only["items"][0]["reason"] == "=cmd|' /C calc'!A0"

    by_category = client.get(
        f"/api/v1/reports/movements?category_id={electronics['id']}",
        headers=headers,
    ).json()
    assert by_category["summary"]["total_movements"] == 2
    assert by_category["summary"]["total_in_quantity"] == 10
    assert by_category["summary"]["total_out_quantity"] == 3

    searched = client.get("/api/v1/reports/movements?q=second", headers=headers).json()
    assert searched["summary"]["total_movements"] == 2
    assert {item["product"]["sku"] for item in searched["items"]} == {"MOVE-2"}

    today = datetime.now(UTC).date()
    dated = client.get(
        f"/api/v1/reports/movements?date_from={today.isoformat()}&date_to={today.isoformat()}",
        headers=headers,
    ).json()
    assert dated["summary"]["total_movements"] == 4

    paged = client.get(
        "/api/v1/reports/movements?page=2&page_size=2",
        headers=headers,
    ).json()
    assert paged["total"] == 4
    assert paged["pages"] == 2
    assert len(paged["items"]) == 2

    ascending = client.get(
        "/api/v1/reports/movements?sort_order=asc",
        headers=headers,
    ).json()
    assert [item["movement_type"] for item in ascending["items"]] == [
        "in",
        "in",
        "out",
        "adjustment",
    ]

    invalid = client.get(
        f"/api/v1/reports/movements?date_from={today.isoformat()}"
        f"&date_to={(today - timedelta(days=1)).isoformat()}",
        headers=headers,
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "invalid_date_range"

    exported = client.get("/api/v1/reports/movements/export", headers=headers)
    assert exported.status_code == 200
    assert exported.text.startswith("\ufeff")
    assert "movement-history-report-" in exported.headers["content-disposition"]
    rows = _parse_csv(exported.text)
    assert rows[0] == [
        "created_at_utc",
        "product",
        "sku",
        "category",
        "movement_type",
        "quantity",
        "previous_quantity",
        "new_quantity",
        "delta",
        "reason",
        "notes",
        "supplier",
        "recorded_by",
    ]
    move_one_rows = [row for row in rows[1:] if row[2] == "MOVE-1"]
    assert len(move_one_rows) == 2
    assert all(row[1] == "'=HYPERLINK(\"http://example.com\")" for row in move_one_rows)
    assert any(
        row[4] == "Stock Out" and row[9] == "'=cmd|' /C calc'!A0" for row in move_one_rows
    )
    assert any(row[2] == "MOVE-2" and row[8] == "2" for row in rows[1:])

    filtered_export = client.get(
        "/api/v1/reports/movements/export?movement_type=in",
        headers=headers,
    )
    filtered_rows = _parse_csv(filtered_export.text)
    assert {row[4] for row in filtered_rows[1:]} == {"Stock In"}

    assert client.get("/api/v1/reports/movements").status_code == 401
    viewer_token = _viewer_token(client, new_client, organization_id)
    viewer_headers = auth_headers(viewer_token)
    assert (
        client.get(
            "/api/v1/reports/movements",
            headers=viewer_headers,
        ).status_code
        == 200
    )
    viewer_export = client.get(
        "/api/v1/reports/movements/export",
        headers=viewer_headers,
    )
    assert viewer_export.status_code == 200
    assert viewer_export.headers["content-type"].startswith("text/csv")


def test_reports_are_isolated_by_organization(client, new_client):
    first_admin = setup_admin(client)
    first_token = first_admin["access_token"]
    first_headers = auth_headers(first_token)
    first_category = create_category(client, first_token, "First Category")
    first_product = create_product(
        client,
        first_token,
        first_category["id"],
        sku="FIRST-1",
        name="First Org Product",
        initial_quantity=8,
        cost_price="2.00",
    )

    create_org_with_admin("Second Org", "second@example.com")
    second_client = new_client()
    second_token = login(second_client, "second@example.com", "AdminPass123!")["access_token"]
    second_headers = auth_headers(second_token)
    second_category = create_category(second_client, second_token, "Second Category")
    second_product = create_product(
        second_client,
        second_token,
        second_category["id"],
        sku="SECOND-1",
        name="Second Org Product",
        initial_quantity=3,
        cost_price="5.00",
    )

    first_report = client.get("/api/v1/reports/inventory", headers=first_headers).json()
    assert first_report["summary"]["total_products"] == 1
    assert first_report["summary"]["total_units"] == 8
    assert {item["sku"] for item in first_report["items"]} == {"FIRST-1"}

    second_report = second_client.get(
        "/api/v1/reports/inventory",
        headers=second_headers,
    ).json()
    assert second_report["summary"]["total_products"] == 1
    assert second_report["summary"]["total_units"] == 3
    assert {item["sku"] for item in second_report["items"]} == {"SECOND-1"}

    first_movements = client.get(
        "/api/v1/reports/movements",
        headers=first_headers,
    ).json()
    assert first_movements["summary"]["total_movements"] == 1
    assert {item["product"]["sku"] for item in first_movements["items"]} == {"FIRST-1"}

    second_movements = second_client.get(
        "/api/v1/reports/movements",
        headers=second_headers,
    ).json()
    assert second_movements["summary"]["total_movements"] == 1
    assert {item["product"]["sku"] for item in second_movements["items"]} == {"SECOND-1"}

    first_export = client.get("/api/v1/reports/inventory/export", headers=first_headers)
    assert "FIRST-1" in first_export.text
    assert "SECOND-1" not in first_export.text
    second_export = second_client.get(
        "/api/v1/reports/inventory/export",
        headers=second_headers,
    )
    assert "SECOND-1" in second_export.text
    assert "FIRST-1" not in second_export.text

    first_flow = client.get("/api/v1/reports/stock-flow", headers=first_headers).json()
    assert first_flow["summary"]["total_in_quantity"] == 8
    assert first_flow["summary"]["total_movements"] == 1
    assert [
        (row["category_name"], row["stock_in"], row["net"])
        for row in first_flow["by_category"]
    ] == [("First Category", 8, 8)]
    second_flow = second_client.get(
        "/api/v1/reports/stock-flow",
        headers=second_headers,
    ).json()
    assert second_flow["summary"]["total_in_quantity"] == 3
    assert second_flow["summary"]["total_movements"] == 1
    assert [
        (row["category_name"], row["stock_in"], row["net"])
        for row in second_flow["by_category"]
    ] == [("Second Category", 3, 3)]

    foreign_category_flow = client.get(
        f"/api/v1/reports/stock-flow?category_id={second_category['id']}",
        headers=first_headers,
    ).json()
    assert foreign_category_flow["summary"]["total_movements"] == 0
    assert foreign_category_flow["by_category"] == []
    foreign_product_flow = client.get(
        f"/api/v1/reports/stock-flow?product_id={second_product['id']}",
        headers=first_headers,
    ).json()
    assert foreign_product_flow["summary"]["total_movements"] == 0
    assert foreign_product_flow["by_category"] == []
    foreign_movements = client.get(
        f"/api/v1/reports/movements?category_id={second_category['id']}",
        headers=first_headers,
    ).json()
    assert foreign_movements["summary"]["total_movements"] == 0
    assert foreign_movements["items"] == []

    today = datetime.now(UTC).date().isoformat()
    today_query = f"date_from={today}&date_to={today}&interval=day"
    first_flow_export = client.get(
        f"/api/v1/reports/stock-flow/export?{today_query}",
        headers=first_headers,
    )
    second_flow_export = second_client.get(
        f"/api/v1/reports/stock-flow/export?{today_query}",
        headers=second_headers,
    )
    first_flow_rows = _parse_csv(first_flow_export.text)
    second_flow_rows = _parse_csv(second_flow_export.text)
    assert first_flow_rows[1] == [today, "8", "0", "0", "8", "1", "0", "0"]
    assert second_flow_rows[1] == [today, "3", "0", "0", "3", "1", "0", "0"]

    first_movements_export = client.get(
        "/api/v1/reports/movements/export",
        headers=first_headers,
    )
    assert "FIRST-1" in first_movements_export.text
    assert "SECOND-1" not in first_movements_export.text
    second_movements_export = second_client.get(
        "/api/v1/reports/movements/export",
        headers=second_headers,
    )
    assert "SECOND-1" in second_movements_export.text
    assert "FIRST-1" not in second_movements_export.text

    assert first_product["id"] and second_product["id"]


def test_stock_flow_buckets_by_organization_timezone(client, db_session):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)
    organization_id = UUID(admin["user"]["organization_id"])
    user_id = UUID(admin["user"]["id"])

    updated = client.patch(
        "/api/v1/organization",
        headers=headers,
        json={"timezone": "America/New_York"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["timezone"] == "America/New_York"

    category = create_category(client, token, "Timezone Category")
    product = create_product(
        client,
        token,
        category["id"],
        sku="TZ-1",
        name="Timezone Product",
        initial_quantity=0,
    )
    product_id = UUID(product["id"])

    # America/New_York is UTC-5 in January. Local dates:
    # 03:30 UTC Jan 15 -> Jan 14; 05:30 UTC Jan 15 -> Jan 15;
    # 04:30 UTC Jan 19 -> Jan 18; 05:30 UTC Jan 19 -> Jan 19;
    # 04:30 UTC Feb 1 -> Jan 31.
    db_session.add_all(
        [
            StockMovement(
                organization_id=organization_id,
                product_id=product_id,
                movement_type="in",
                quantity=2,
                previous_quantity=0,
                new_quantity=2,
                reason="Local Jan 14",
                created_by_id=user_id,
                created_at=datetime(2026, 1, 15, 3, 30, tzinfo=UTC),
            ),
            StockMovement(
                organization_id=organization_id,
                product_id=product_id,
                movement_type="in",
                quantity=3,
                previous_quantity=2,
                new_quantity=5,
                reason="Local Jan 15",
                created_by_id=user_id,
                created_at=datetime(2026, 1, 15, 5, 30, tzinfo=UTC),
            ),
            StockMovement(
                organization_id=organization_id,
                product_id=product_id,
                movement_type="out",
                quantity=1,
                previous_quantity=5,
                new_quantity=4,
                reason="Local Jan 18",
                created_by_id=user_id,
                created_at=datetime(2026, 1, 19, 4, 30, tzinfo=UTC),
            ),
            StockMovement(
                organization_id=organization_id,
                product_id=product_id,
                movement_type="in",
                quantity=4,
                previous_quantity=4,
                new_quantity=8,
                reason="Local Jan 19",
                created_by_id=user_id,
                created_at=datetime(2026, 1, 19, 5, 30, tzinfo=UTC),
            ),
            StockMovement(
                organization_id=organization_id,
                product_id=product_id,
                movement_type="adjustment",
                quantity=1,
                previous_quantity=8,
                new_quantity=7,
                reason="Local Jan 31",
                created_by_id=user_id,
                created_at=datetime(2026, 2, 1, 4, 30, tzinfo=UTC),
            ),
        ]
    )
    db_session.commit()

    base = f"/api/v1/reports/stock-flow?product_id={product_id}"
    daily = client.get(
        f"{base}&date_from=2026-01-14&date_to=2026-01-19&interval=day",
        headers=headers,
    )
    assert daily.status_code == 200, daily.text
    report = daily.json()
    assert report["date_from"] == "2026-01-14"
    assert report["date_to"] == "2026-01-19"
    assert [
        (
            point["period"],
            point["stock_in"],
            point["stock_out"],
            point["adjustment_delta"],
            point["net"],
        )
        for point in report["series"]
    ] == [
        ("2026-01-14", 2, 0, 0, 2),
        ("2026-01-15", 3, 0, 0, 3),
        ("2026-01-16", 0, 0, 0, 0),
        ("2026-01-17", 0, 0, 0, 0),
        ("2026-01-18", 0, 1, 0, -1),
        ("2026-01-19", 4, 0, 0, 4),
    ]
    assert report["summary"] == {
        "total_in_quantity": 9,
        "total_out_quantity": 1,
        "total_adjustment_delta": 0,
        "net_quantity": 8,
        "in_movements": 3,
        "out_movements": 1,
        "adjustment_movements": 0,
        "total_movements": 4,
    }

    only_jan_15 = client.get(
        f"{base}&date_from=2026-01-15&date_to=2026-01-15&interval=day",
        headers=headers,
    ).json()
    assert only_jan_15["summary"]["total_in_quantity"] == 3
    assert only_jan_15["summary"]["total_out_quantity"] == 0
    assert only_jan_15["summary"]["total_movements"] == 1
    assert only_jan_15["series"][0]["period"] == "2026-01-15"
    assert only_jan_15["series"][0]["stock_in"] == 3

    weekly = client.get(
        f"{base}&date_from=2026-01-14&date_to=2026-01-19&interval=week",
        headers=headers,
    ).json()
    assert [
        (point["period"], point["stock_in"], point["stock_out"], point["net"])
        for point in weekly["series"]
    ] == [
        ("2026-01-12", 5, 1, 4),
        ("2026-01-19", 4, 0, 4),
    ]
    assert weekly["summary"]["total_movements"] == 4
    assert sum(point["in_movements"] for point in weekly["series"]) == 3
    assert sum(point["out_movements"] for point in weekly["series"]) == 1

    monthly = client.get(
        f"{base}&date_from=2026-01-14&date_to=2026-02-02&interval=month",
        headers=headers,
    ).json()
    assert [
        (
            point["period"],
            point["stock_in"],
            point["stock_out"],
            point["adjustment_delta"],
            point["net"],
        )
        for point in monthly["series"]
    ] == [
        ("2026-01-01", 9, 1, -1, 7),
        ("2026-02-01", 0, 0, 0, 0),
    ]
    assert monthly["summary"] == {
        "total_in_quantity": 9,
        "total_out_quantity": 1,
        "total_adjustment_delta": -1,
        "net_quantity": 7,
        "in_movements": 3,
        "out_movements": 1,
        "adjustment_movements": 1,
        "total_movements": 5,
    }


def test_report_queries_ignore_movements_for_foreign_org_products(
    client, new_client, db_session
):
    first_admin = setup_admin(client)
    first_token = first_admin["access_token"]
    first_headers = auth_headers(first_token)
    first_org_id = UUID(first_admin["user"]["organization_id"])
    first_user_id = UUID(first_admin["user"]["id"])

    create_org_with_admin("Second Org", "second@example.com")
    second_client = new_client()
    second_token = login(second_client, "second@example.com", "AdminPass123!")["access_token"]
    second_category = create_category(second_client, second_token, "Secret Category")
    second_product = create_product(
        second_client,
        second_token,
        second_category["id"],
        sku="SECRET-1",
        name="Secret Product",
        initial_quantity=0,
    )

    # Simulate a corrupted row: the movement claims the first org, but points at
    # the second org's product. Report joins must not leak the foreign product.
    db_session.add(
        StockMovement(
            organization_id=first_org_id,
            product_id=UUID(second_product["id"]),
            movement_type="in",
            quantity=5,
            previous_quantity=0,
            new_quantity=5,
            reason="Cross-org corruption",
            created_by_id=first_user_id,
            created_at=datetime.now(UTC),
        )
    )
    db_session.commit()

    flow_response = client.get("/api/v1/reports/stock-flow", headers=first_headers)
    assert flow_response.status_code == 200, flow_response.text
    flow = flow_response.json()
    assert flow["summary"]["total_movements"] == 0
    assert flow["summary"]["total_in_quantity"] == 0
    assert flow["by_category"] == []
    assert all(point["stock_in"] == 0 for point in flow["series"])

    movements_response = client.get("/api/v1/reports/movements", headers=first_headers)
    assert movements_response.status_code == 200, movements_response.text
    movements = movements_response.json()
    assert movements["summary"]["total_movements"] == 0
    assert movements["items"] == []
    movement_export = client.get(
        "/api/v1/reports/movements/export",
        headers=first_headers,
    )
    assert "SECRET-1" not in movement_export.text
    assert "Cross-org corruption" not in movement_export.text

    flow_export = client.get(
        "/api/v1/reports/stock-flow/export?interval=day",
        headers=first_headers,
    )
    for row in _parse_csv(flow_export.text)[1:]:
        assert row[1:5] == ["0", "0", "0", "0"]

    second_inventory = second_client.get(
        "/api/v1/reports/inventory",
        headers=auth_headers(second_token),
    ).json()
    assert second_inventory["summary"]["total_products"] == 1
    assert [item["sku"] for item in second_inventory["items"]] == ["SECRET-1"]
