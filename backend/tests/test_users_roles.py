from __future__ import annotations

from app.models import Role

from tests.helpers import (
    ADMIN_PASSWORD,
    MANAGER_PASSWORD,
    VIEWER_PASSWORD,
    add_user_to_org,
    auth_headers,
    login,
    setup_admin,
)


def test_role_matrix(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    admin_token = admin["access_token"]

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)

    manager_client = new_client()
    manager = login(manager_client, "manager@example.com", MANAGER_PASSWORD)
    viewer_client = new_client()
    viewer = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)

    allowed = client.get("/api/v1/users", headers=auth_headers(admin_token))
    assert allowed.status_code == 200
    assert allowed.json()["total"] == 3

    for token in (manager["access_token"], viewer["access_token"]):
        denied = client.get("/api/v1/users", headers=auth_headers(token))
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "forbidden"

    invitation_payload = {"email": "invitee@example.com", "role": "viewer"}
    created = client.post(
        "/api/v1/invitations",
        headers=auth_headers(admin_token),
        json=invitation_payload,
    )
    assert created.status_code == 201

    for token in (manager["access_token"], viewer["access_token"]):
        denied = client.post(
            "/api/v1/invitations",
            headers=auth_headers(token),
            json={"email": "blocked@example.com", "role": "viewer"},
        )
        assert denied.status_code == 403

    viewer_org = viewer_client.get(
        "/api/v1/organization",
        headers=auth_headers(viewer["access_token"]),
    )
    assert viewer_org.status_code == 200
    assert viewer_org.json()["name"] == "Acme Inc"

    manager_org = manager_client.get(
        "/api/v1/organization",
        headers=auth_headers(manager["access_token"]),
    )
    assert manager_org.status_code == 200

    for token in (manager["access_token"], viewer["access_token"]):
        denied = client.patch(
            "/api/v1/organization",
            headers=auth_headers(token),
            json={"name": "Hacked"},
        )
        assert denied.status_code == 403

    updated = client.patch(
        "/api/v1/organization",
        headers=auth_headers(admin_token),
        json={"name": "Renamed Inc"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed Inc"

    viewer_patch = client.patch(
        f"/api/v1/users/{viewer['user']['id']}",
        headers=auth_headers(viewer["access_token"]),
        json={"full_name": "Nope"},
    )
    assert viewer_patch.status_code == 403


def test_role_changes_apply_to_existing_tokens(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    admin_token = admin["access_token"]
    user_id = add_user_to_org(
        organization_id,
        "user@example.com",
        VIEWER_PASSWORD,
        Role.VIEWER,
        full_name="Regular User",
    )

    user_client = new_client()
    user_token = login(user_client, "user@example.com", VIEWER_PASSWORD)["access_token"]

    assert user_client.get("/api/v1/users", headers=auth_headers(user_token)).status_code == 403

    promoted = client.patch(
        f"/api/v1/users/{user_id}",
        headers=auth_headers(admin_token),
        json={"role": "admin"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"
    assert user_client.get("/api/v1/users", headers=auth_headers(user_token)).status_code == 200

    demoted = client.patch(
        f"/api/v1/users/{user_id}",
        headers=auth_headers(admin_token),
        json={"role": "viewer"},
    )
    assert demoted.status_code == 200
    assert demoted.json()["role"] == "viewer"
    assert user_client.get("/api/v1/users", headers=auth_headers(user_token)).status_code == 403

    renamed = client.patch(
        f"/api/v1/users/{user_id}",
        headers=auth_headers(admin_token),
        json={"full_name": "Updated Person"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["full_name"] == "Updated Person"


def test_last_admin_and_self_deactivation(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    admin_id = admin["user"]["id"]
    admin_token = admin["access_token"]
    admin_headers = auth_headers(admin_token)

    self_deactivate = client.patch(
        f"/api/v1/users/{admin_id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert self_deactivate.status_code == 409
    assert self_deactivate.json()["error"]["code"] == "cannot_deactivate_self"

    last_admin = client.patch(
        f"/api/v1/users/{admin_id}",
        headers=admin_headers,
        json={"role": "viewer"},
    )
    assert last_admin.status_code == 409
    assert last_admin.json()["error"]["code"] == "last_admin"

    second_admin_id = add_user_to_org(
        organization_id,
        "admin2@example.com",
        ADMIN_PASSWORD,
        Role.ADMIN,
        full_name="Second Admin",
    )
    second_client = new_client()
    second_token = login(second_client, "admin2@example.com", ADMIN_PASSWORD)["access_token"]
    second_headers = auth_headers(second_token)

    self_demote = client.patch(
        f"/api/v1/users/{admin_id}",
        headers=admin_headers,
        json={"role": "viewer"},
    )
    assert self_demote.status_code == 200
    assert self_demote.json()["role"] == "viewer"

    assert client.get("/api/v1/users", headers=admin_headers).status_code == 403

    last_admin_again = second_client.patch(
        f"/api/v1/users/{second_admin_id}",
        headers=second_headers,
        json={"role": "viewer"},
    )
    assert last_admin_again.status_code == 409
    assert last_admin_again.json()["error"]["code"] == "last_admin"

    second_self_deactivate = second_client.patch(
        f"/api/v1/users/{second_admin_id}",
        headers=second_headers,
        json={"is_active": False},
    )
    assert second_self_deactivate.status_code == 409

    deactivate_first = second_client.patch(
        f"/api/v1/users/{admin_id}",
        headers=second_headers,
        json={"is_active": False},
    )
    assert deactivate_first.status_code == 200
    assert deactivate_first.json()["is_active"] is False

    me = client.get("/api/v1/auth/me", headers=admin_headers)
    assert me.status_code == 401
    assert me.json()["error"]["code"] == "account_inactive"

    refresh = client.post("/api/v1/auth/refresh")
    assert refresh.status_code == 401
    assert refresh.json()["error"]["code"] == "refresh_session_expired"

    login_attempt = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": ADMIN_PASSWORD},
    )
    assert login_attempt.status_code == 403
    assert login_attempt.json()["error"]["code"] == "account_inactive"


def test_list_users_pagination_and_filters(client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)

    add_user_to_org(
        organization_id,
        "alice.manager@example.com",
        MANAGER_PASSWORD,
        Role.MANAGER,
        full_name="Alice Manager",
    )
    add_user_to_org(
        organization_id,
        "bob.viewer@example.com",
        VIEWER_PASSWORD,
        Role.VIEWER,
        full_name="Bob Viewer",
    )
    add_user_to_org(
        organization_id,
        "carol.inactive@example.com",
        VIEWER_PASSWORD,
        Role.VIEWER,
        full_name="Carol Inactive",
        is_active=False,
    )

    first_page = client.get("/api/v1/users?page=1&page_size=2", headers=headers)
    assert first_page.status_code == 200
    page_data = first_page.json()
    assert page_data["total"] == 4
    assert page_data["pages"] == 2
    assert page_data["page"] == 1
    assert page_data["page_size"] == 2
    assert len(page_data["items"]) == 2

    second_page = client.get("/api/v1/users?page=2&page_size=2", headers=headers).json()
    assert len(second_page["items"]) == 2
    first_ids = {item["id"] for item in page_data["items"]}
    second_ids = {item["id"] for item in second_page["items"]}
    assert first_ids.isdisjoint(second_ids)

    search = client.get("/api/v1/users?q=alice", headers=headers).json()
    assert search["total"] == 1
    assert search["items"][0]["email"] == "alice.manager@example.com"

    viewers = client.get("/api/v1/users?role=viewer", headers=headers).json()
    assert viewers["total"] == 2
    assert {item["email"] for item in viewers["items"]} == {
        "bob.viewer@example.com",
        "carol.inactive@example.com",
    }

    inactive = client.get("/api/v1/users?is_active=false", headers=headers).json()
    assert inactive["total"] == 1
    assert inactive["items"][0]["email"] == "carol.inactive@example.com"

    combined = client.get(
        "/api/v1/users?role=viewer&is_active=true&q=bob",
        headers=headers,
    ).json()
    assert combined["total"] == 1
    assert combined["items"][0]["email"] == "bob.viewer@example.com"

    assert client.get("/api/v1/users?page=0", headers=headers).status_code == 422
    assert client.get("/api/v1/users?page_size=101", headers=headers).status_code == 422


def test_update_unknown_user_returns_404(client):
    admin = setup_admin(client)
    response = client.patch(
        "/api/v1/users/00000000-0000-0000-0000-000000000000",
        headers=auth_headers(admin["access_token"]),
        json={"full_name": "Ghost"},
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "user_not_found"
