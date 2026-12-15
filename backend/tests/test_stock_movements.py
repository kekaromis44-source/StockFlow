from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import UUID

from app.core.errors import ConflictError
from app.db.session import get_session_factory
from app.models import Role
from app.schemas.stock_movement import StockOutRequest
from app.services import stock_service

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


def test_stock_in_out_adjustment_history_and_validation(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    admin_id = admin["user"]["id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    category = create_category(client, token, "Electronics")
    supplier = create_supplier(client, token, "Acme Supply")
    product = create_product(
        client,
        token,
        category["id"],
        sku="WIDGET-1",
        name="Widget",
        initial_quantity=50,
        min_stock=10,
        supplier_id=supplier["id"],
    )
    product_id = product["id"]

    stock_in = post_movement(
        client,
        token,
        movement_type="in",
        product_id=product_id,
        quantity=20,
        reason="Purchase",
        notes="PO-1",
    )
    assert stock_in.status_code == 201, stock_in.text
    stock_in_body = stock_in.json()
    assert stock_in_body["movement_type"] == "in"
    assert stock_in_body["quantity"] == 20
    assert stock_in_body["previous_quantity"] == 50
    assert stock_in_body["new_quantity"] == 70
    assert stock_in_body["reason"] == "Purchase"
    assert stock_in_body["notes"] == "PO-1"
    assert stock_in_body["supplier"]["id"] == supplier["id"]
    assert stock_in_body["created_by"]["id"] == admin_id
    assert stock_in_body["created_at"]

    stock_out = post_movement(
        client,
        token,
        movement_type="out",
        product_id=product_id,
        quantity=5,
        reason="Sale",
    )
    assert stock_out.status_code == 201, stock_out.text
    stock_out_body = stock_out.json()
    assert stock_out_body["movement_type"] == "out"
    assert stock_out_body["quantity"] == 5
    assert stock_out_body["previous_quantity"] == 70
    assert stock_out_body["new_quantity"] == 65
    assert stock_out_body["supplier"] is None

    adjustment = post_movement(
        client,
        token,
        movement_type="adjustment",
        product_id=product_id,
        new_quantity=60,
        reason="Stock count",
    )
    assert adjustment.status_code == 201, adjustment.text
    adjustment_body = adjustment.json()
    assert adjustment_body["movement_type"] == "adjustment"
    assert adjustment_body["quantity"] == 5
    assert adjustment_body["previous_quantity"] == 65
    assert adjustment_body["new_quantity"] == 60
    assert adjustment_body["supplier"] is None

    product_after = client.get(f"/api/v1/products/{product_id}", headers=headers).json()
    assert product_after["quantity"] == 60

    history = client.get(
        f"/api/v1/stock-movements?product_id={product_id}",
        headers=headers,
    )
    assert history.status_code == 200
    history_body = history.json()
    assert history_body["total"] == 4
    assert [item["movement_type"] for item in history_body["items"]] == [
        "adjustment",
        "out",
        "in",
        "in",
    ]
    assert [item["new_quantity"] for item in history_body["items"]] == [60, 65, 70, 50]

    paged = client.get(
        f"/api/v1/stock-movements?product_id={product_id}&page=1&page_size=2",
        headers=headers,
    ).json()
    assert paged["total"] == 4
    assert paged["pages"] == 2
    assert len(paged["items"]) == 2

    oldest_first = client.get(
        f"/api/v1/stock-movements?product_id={product_id}&sort_order=asc",
        headers=headers,
    ).json()
    assert oldest_first["items"][0]["previous_quantity"] == 0
    assert oldest_first["items"][0]["reason"] == "Initial stock"

    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&movement_type=in",
            headers=headers,
        ).json()["total"]
        == 2
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&movement_type=out",
            headers=headers,
        ).json()["total"]
        == 1
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&movement_type=adjustment",
            headers=headers,
        ).json()["total"]
        == 1
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&supplier_id={supplier['id']}",
            headers=headers,
        ).json()["total"]
        == 2
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&created_by_id={admin_id}",
            headers=headers,
        ).json()["total"]
        == 4
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&category_id={category['id']}",
            headers=headers,
        ).json()["total"]
        == 4
    )
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&q=Sale",
            headers=headers,
        ).json()["total"]
        == 1
    )

    today = datetime.now(UTC).date()
    today_filtered = client.get(
        f"/api/v1/stock-movements?product_id={product_id}"
        f"&date_from={today.isoformat()}&date_to={today.isoformat()}",
        headers=headers,
    ).json()
    assert today_filtered["total"] == 4

    future = (today + timedelta(days=1)).isoformat()
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}&date_from={future}",
            headers=headers,
        ).json()["total"]
        == 0
    )
    invalid_range = client.get(
        f"/api/v1/stock-movements?date_from={future}&date_to={today.isoformat()}",
        headers=headers,
    )
    assert invalid_range.status_code == 400
    assert invalid_range.json()["error"]["code"] == "invalid_date_range"

    insufficient = post_movement(
        client,
        token,
        movement_type="out",
        product_id=product_id,
        quantity=61,
        reason="Oversell",
    )
    assert insufficient.status_code == 409
    assert insufficient.json()["error"]["code"] == "insufficient_stock"
    assert insufficient.json()["error"]["details"] == {"available": 60, "requested": 61}
    assert client.get(f"/api/v1/products/{product_id}", headers=headers).json()["quantity"] == 60
    assert (
        client.get(
            f"/api/v1/stock-movements?product_id={product_id}",
            headers=headers,
        ).json()["total"]
        == 4
    )

    no_change = post_movement(
        client,
        token,
        movement_type="adjustment",
        product_id=product_id,
        new_quantity=60,
        reason="No-op",
    )
    assert no_change.status_code == 400
    assert no_change.json()["error"]["code"] == "adjustment_no_change"

    invalid_payloads = [
        {"movement_type": "in", "product_id": product_id, "quantity": 0, "reason": "x"},
        {"movement_type": "in", "product_id": product_id, "quantity": -5, "reason": "x"},
        {
            "movement_type": "in",
            "product_id": product_id,
            "quantity": 1_000_000_001,
            "reason": "x",
        },
        {"movement_type": "in", "product_id": product_id, "quantity": 1, "reason": "   "},
        {
            "movement_type": "in",
            "product_id": product_id,
            "quantity": 1,
            "reason": "x",
            "notes": "n" * 2001,
        },
        {
            "movement_type": "in",
            "product_id": product_id,
            "quantity": 1,
            "reason": "x",
            "new_quantity": 70,
        },
        {"movement_type": "adjustment", "product_id": product_id, "reason": "x"},
        {
            "movement_type": "adjustment",
            "product_id": product_id,
            "quantity": 1,
            "reason": "x",
        },
        {
            "movement_type": "adjustment",
            "product_id": product_id,
            "new_quantity": -1,
            "reason": "x",
        },
        {
            "movement_type": "transfer",
            "product_id": product_id,
            "quantity": 1,
            "reason": "x",
        },
    ]
    for payload in invalid_payloads:
        response = client.post(
            "/api/v1/stock-movements",
            headers=headers,
            json=payload,
        )
        assert response.status_code == 422, payload

    missing_product = post_movement(
        client,
        token,
        movement_type="in",
        product_id="00000000-0000-0000-0000-000000000000",
        quantity=1,
        reason="Missing",
    )
    assert missing_product.status_code == 404
    assert missing_product.json()["error"]["code"] == "product_not_found"

    movement_id = stock_in_body["id"]
    patch_attempt = client.patch(
        f"/api/v1/stock-movements/{movement_id}",
        headers=headers,
        json={"reason": "Tampered"},
    )
    assert patch_attempt.status_code == 405
    assert patch_attempt.json()["error"]["code"] == "method_not_allowed"
    delete_attempt = client.delete(
        f"/api/v1/stock-movements/{movement_id}",
        headers=headers,
    )
    assert delete_attempt.status_code == 405

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    manager_client = new_client()
    manager_token = login(manager_client, "manager@example.com", MANAGER_PASSWORD)["access_token"]
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]

    viewer_post = post_movement(
        client,
        viewer_token,
        movement_type="in",
        product_id=product_id,
        quantity=1,
        reason="Forbidden",
    )
    assert viewer_post.status_code == 403
    manager_post = post_movement(
        client,
        manager_token,
        movement_type="in",
        product_id=product_id,
        quantity=1,
        reason="Restock",
    )
    assert manager_post.status_code == 201
    assert (
        client.get(
            "/api/v1/stock-movements",
            headers=auth_headers(viewer_token),
        ).status_code
        == 200
    )

    other_client = new_client()
    create_org_with_admin("Other Org", "other-admin@example.com")
    other_token = login(other_client, "other-admin@example.com", ADMIN_PASSWORD)["access_token"]
    other_headers = auth_headers(other_token)
    assert (
        post_movement(
            other_client,
            other_token,
            movement_type="in",
            product_id=product_id,
            quantity=1,
            reason="Cross-tenant",
        ).status_code
        == 404
    )
    assert (
        other_client.get(
            f"/api/v1/stock-movements/{movement_id}",
            headers=other_headers,
        ).status_code
        == 404
    )
    assert other_client.get("/api/v1/stock-movements", headers=other_headers).json()["total"] == 0


def test_concurrent_stock_out_prevents_oversell(client):
    admin = setup_admin(client)
    organization_id = UUID(admin["user"]["organization_id"])
    user_id = UUID(admin["user"]["id"])
    token = admin["access_token"]
    headers = auth_headers(token)

    category = create_category(client, token, "Electronics")
    product = create_product(
        client,
        token,
        category["id"],
        sku="CONCURRENT-1",
        initial_quantity=100,
        min_stock=0,
    )
    product_id = UUID(product["id"])

    def sell_one() -> str:
        with get_session_factory()() as session:
            try:
                stock_service.create_movement(
                    session,
                    organization_id=organization_id,
                    user_id=user_id,
                    payload=StockOutRequest(
                        movement_type="out",
                        product_id=product_id,
                        quantity=30,
                        reason="Concurrent sale",
                    ),
                )
                return "ok"
            except ConflictError as exc:
                return exc.code

    with ThreadPoolExecutor(max_workers=5) as executor:
        results = list(executor.map(lambda _: sell_one(), range(5)))

    assert results.count("ok") == 3
    assert results.count("insufficient_stock") == 2

    final_product = client.get(f"/api/v1/products/{product_id}", headers=headers).json()
    assert final_product["quantity"] == 10

    movements = client.get(
        f"/api/v1/stock-movements?product_id={product_id}",
        headers=headers,
    ).json()
    assert movements["total"] == 4
    assert movements["items"][0]["movement_type"] == "out"
    assert {item["new_quantity"] for item in movements["items"]} == {100, 70, 40, 10}
