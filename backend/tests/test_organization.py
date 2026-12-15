from __future__ import annotations

import pytest

from tests.helpers import auth_headers, setup_admin


def test_organization_settings_update(client):
    admin = setup_admin(client, org_name="Old Name", currency="USD", timezone="UTC")
    headers = auth_headers(admin["access_token"])

    current = client.get("/api/v1/organization", headers=headers)
    assert current.status_code == 200
    current_body = current.json()
    assert current_body["name"] == "Old Name"
    assert current_body["currency"] == "USD"
    assert current_body["timezone"] == "UTC"

    updated = client.patch(
        "/api/v1/organization",
        headers=headers,
        json={
            "name": "  New Name  ",
            "currency": "eur",
            "timezone": "Europe/Moscow",
        },
    )
    assert updated.status_code == 200, updated.text
    updated_body = updated.json()
    assert updated_body["name"] == "New Name"
    assert updated_body["currency"] == "EUR"
    assert updated_body["timezone"] == "Europe/Moscow"

    me = client.get("/api/v1/auth/me", headers=headers).json()
    assert me["organization_name"] == "New Name"
    assert me["currency"] == "EUR"
    assert me["timezone"] == "Europe/Moscow"

    empty_update = client.patch("/api/v1/organization", headers=headers, json={})
    assert empty_update.status_code == 200
    assert empty_update.json()["currency"] == "EUR"


@pytest.mark.parametrize(
    "payload",
    [
        {"currency": "US"},
        {"currency": "EURO"},
        {"currency": "123"},
        {"timezone": "Mars/Phobos"},
        {"timezone": "   "},
        {"name": "   "},
        {"name": "x" * 121},
        {"currency": "USD", "unexpected": True},
    ],
)
def test_organization_settings_validation(client, payload):
    admin = setup_admin(client)
    headers = auth_headers(admin["access_token"])
    response = client.patch("/api/v1/organization", headers=headers, json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_organization_requires_authentication(client):
    setup_admin(client)
    client.cookies.clear()
    assert client.get("/api/v1/organization").status_code == 401
    assert client.patch("/api/v1/organization", json={"name": "No Auth"}).status_code == 401
