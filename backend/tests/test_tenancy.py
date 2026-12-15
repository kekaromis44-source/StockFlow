from __future__ import annotations

from tests.helpers import (
    ADMIN_PASSWORD,
    auth_headers,
    create_org_with_admin,
    login,
    setup_admin,
)


def test_organizations_are_isolated(client, new_client):
    admin_a = setup_admin(client, org_name="Org A", email="admin-a@example.com")
    organization_a = admin_a["user"]["organization_id"]
    token_a = admin_a["access_token"]
    headers_a = auth_headers(token_a)

    organization_b, admin_b_id = create_org_with_admin("Org B", "admin-b@example.com")
    assert organization_a != str(organization_b)

    client_b = new_client()
    admin_b = login(client_b, "admin-b@example.com", ADMIN_PASSWORD)
    token_b = admin_b["access_token"]
    headers_b = auth_headers(token_b)

    users_a = client.get("/api/v1/users", headers=headers_a)
    assert users_a.status_code == 200
    assert users_a.json()["total"] == 1
    assert users_a.json()["items"][0]["email"] == "admin-a@example.com"

    users_b = client_b.get("/api/v1/users", headers=headers_b)
    assert users_b.status_code == 200
    assert users_b.json()["total"] == 1
    assert users_b.json()["items"][0]["email"] == "admin-b@example.com"

    cross_update = client.patch(
        f"/api/v1/users/{admin_b_id}",
        headers=headers_a,
        json={"full_name": "Hacked By A"},
    )
    assert cross_update.status_code == 404
    assert cross_update.json()["error"]["code"] == "user_not_found"

    me_b = client_b.get("/api/v1/auth/me", headers=headers_b)
    assert me_b.status_code == 200
    assert me_b.json()["full_name"] == "Org Admin"

    invite_a = client.post(
        "/api/v1/invitations",
        headers=headers_a,
        json={"email": "invite-a@example.com", "role": "viewer"},
    )
    assert invite_a.status_code == 201
    invite_b = client_b.post(
        "/api/v1/invitations",
        headers=headers_b,
        json={"email": "invite-b@example.com", "role": "viewer"},
    )
    assert invite_b.status_code == 201

    cross_revoke = client.delete(
        f"/api/v1/invitations/{invite_b.json()['id']}",
        headers=headers_a,
    )
    assert cross_revoke.status_code == 404
    assert cross_revoke.json()["error"]["code"] == "invitation_not_found"

    list_a = client.get("/api/v1/invitations", headers=headers_a).json()
    assert list_a["total"] == 1
    assert list_a["items"][0]["email"] == "invite-a@example.com"

    list_b = client_b.get("/api/v1/invitations", headers=headers_b).json()
    assert list_b["total"] == 1
    assert list_b["items"][0]["email"] == "invite-b@example.com"

    org_a = client.get("/api/v1/organization", headers=headers_a).json()
    org_b = client_b.get("/api/v1/organization", headers=headers_b).json()
    assert org_a["name"] == "Org A"
    assert org_b["name"] == "Org B"

    rename_a = client.patch(
        "/api/v1/organization",
        headers=headers_a,
        json={"name": "Org A Renamed"},
    )
    assert rename_a.status_code == 200

    org_b_after = client_b.get("/api/v1/organization", headers=headers_b).json()
    assert org_b_after["name"] == "Org B"
    org_a_after = client.get("/api/v1/organization", headers=headers_a).json()
    assert org_a_after["name"] == "Org A Renamed"

    cross_refresh = client_b.get("/api/v1/auth/me", headers=headers_a)
    assert cross_refresh.status_code == 200
    assert cross_refresh.json()["organization_id"] == organization_a
