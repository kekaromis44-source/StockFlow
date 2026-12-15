from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.db.session import get_session_factory
from app.models import Invitation
from sqlalchemy import update

from tests.helpers import (
    ADMIN_PASSWORD,
    VIEWER_PASSWORD,
    auth_headers,
    login,
    setup_admin,
)


def _create_invitation(
    client,
    token: str,
    email: str = "viewer@example.com",
    role: str = "viewer",
) -> dict:
    response = client.post(
        "/api/v1/invitations",
        headers=auth_headers(token),
        json={"email": email, "role": role},
    )
    assert response.status_code == 201, response.text
    data: dict = response.json()
    return data


def _token_from_accept_url(accept_url: str) -> str:
    return accept_url.rsplit("/", 1)[-1]


def test_invitation_create_and_accept(client, new_client):
    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])

    invitation = _create_invitation(
        client,
        admin["access_token"],
        email="Viewer@Example.COM",
        role="viewer",
    )
    assert invitation["email"] == "viewer@example.com"
    assert invitation["role"] == "viewer"
    assert invitation["accept_url"].startswith("http://localhost:5173/invite/")
    token = _token_from_accept_url(invitation["accept_url"])

    pending = client.get("/api/v1/invitations", headers=admin_headers)
    assert pending.status_code == 200
    assert pending.json()["total"] == 1
    assert pending.json()["items"][0]["accept_url"] is None

    invitee_client = new_client()
    accepted = invitee_client.post(
        "/api/v1/auth/accept-invitation",
        json={
            "token": token,
            "full_name": "New Viewer",
            "password": VIEWER_PASSWORD,
        },
    )
    assert accepted.status_code == 201, accepted.text
    accepted_body = accepted.json()
    assert accepted_body["user"]["email"] == "viewer@example.com"
    assert accepted_body["user"]["role"] == "viewer"
    assert accepted_body["access_token"]
    assert "stockflow_refresh" in invitee_client.cookies

    me = invitee_client.get(
        "/api/v1/auth/me",
        headers=auth_headers(accepted_body["access_token"]),
    )
    assert me.status_code == 200
    assert me.json()["full_name"] == "New Viewer"

    assert (
        invitee_client.get(
            "/api/v1/users",
            headers=auth_headers(accepted_body["access_token"]),
        ).status_code
        == 403
    )
    assert (
        invitee_client.get(
            "/api/v1/organization",
            headers=auth_headers(accepted_body["access_token"]),
        ).status_code
        == 200
    )

    second_attempt = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={
            "token": token,
            "full_name": "Duplicate User",
            "password": VIEWER_PASSWORD,
        },
    )
    assert second_attempt.status_code == 400
    assert second_attempt.json()["error"]["code"] == "invitation_invalid"

    pending_after = client.get("/api/v1/invitations", headers=admin_headers).json()
    assert pending_after["total"] == 0

    users = client.get("/api/v1/users?q=viewer", headers=admin_headers).json()
    assert users["total"] == 1
    assert users["items"][0]["email"] == "viewer@example.com"


def test_invitation_duplicates_and_existing_email(client):
    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])

    _create_invitation(client, admin["access_token"], email="viewer@example.com")

    duplicate = client.post(
        "/api/v1/invitations",
        headers=admin_headers,
        json={"email": "viewer@example.com", "role": "manager"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "invitation_pending"

    existing_user = client.post(
        "/api/v1/invitations",
        headers=admin_headers,
        json={"email": "admin@example.com", "role": "viewer"},
    )
    assert existing_user.status_code == 409
    assert existing_user.json()["error"]["code"] == "email_registered"

    invalid_email = client.post(
        "/api/v1/invitations",
        headers=admin_headers,
        json={"email": "not-an-email", "role": "viewer"},
    )
    assert invalid_email.status_code == 422

    invalid_role = client.post(
        "/api/v1/invitations",
        headers=admin_headers,
        json={"email": "other@example.com", "role": "owner"},
    )
    assert invalid_role.status_code == 422


def test_revoke_invitation(client, new_client):
    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])
    invitation = _create_invitation(client, admin["access_token"])

    revoked = client.delete(
        f"/api/v1/invitations/{invitation['id']}",
        headers=admin_headers,
    )
    assert revoked.status_code == 204
    assert client.get("/api/v1/invitations", headers=admin_headers).json()["total"] == 0

    token = _token_from_accept_url(invitation["accept_url"])
    accept = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={"token": token, "full_name": "Ghost User", "password": VIEWER_PASSWORD},
    )
    assert accept.status_code == 400
    assert accept.json()["error"]["code"] == "invitation_invalid"

    missing = client.delete(
        f"/api/v1/invitations/{invitation['id']}",
        headers=admin_headers,
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "invitation_not_found"


def test_expired_invitation_can_be_reissued(client, new_client):
    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])
    invitation = _create_invitation(client, admin["access_token"])

    with get_session_factory()() as session:
        session.execute(
            update(Invitation).values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        session.commit()

    expired_accept = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={
            "token": _token_from_accept_url(invitation["accept_url"]),
            "full_name": "Late User",
            "password": VIEWER_PASSWORD,
        },
    )
    assert expired_accept.status_code == 400
    assert expired_accept.json()["error"]["code"] == "invitation_expired"

    reissued = _create_invitation(client, admin["access_token"])
    assert reissued["id"] != invitation["id"]

    accepted = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={
            "token": _token_from_accept_url(reissued["accept_url"]),
            "full_name": "New Viewer",
            "password": VIEWER_PASSWORD,
        },
    )
    assert accepted.status_code == 201

    listed = client.get("/api/v1/invitations", headers=admin_headers).json()
    assert listed["total"] == 0


def test_accept_invitation_rejects_extra_fields(client, new_client):
    admin = setup_admin(client)
    invitation = _create_invitation(client, admin["access_token"])
    token = _token_from_accept_url(invitation["accept_url"])

    response = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={
            "token": token,
            "full_name": "Privilege Seeker",
            "password": VIEWER_PASSWORD,
            "role": "admin",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"

    # The invitation must still be usable after a rejected attempt.
    accepted = new_client().post(
        "/api/v1/auth/accept-invitation",
        json={"token": token, "full_name": "Normal User", "password": VIEWER_PASSWORD},
    )
    assert accepted.status_code == 201
    assert accepted.json()["user"]["role"] == "viewer"


def test_invitation_pagination(client, new_client):
    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])
    _create_invitation(client, admin["access_token"], email="one@example.com")
    _create_invitation(client, admin["access_token"], email="two@example.com")
    _create_invitation(client, admin["access_token"], email="three@example.com")

    first_page = client.get(
        "/api/v1/invitations?page=1&page_size=2",
        headers=admin_headers,
    ).json()
    assert first_page["total"] == 3
    assert first_page["pages"] == 2
    assert len(first_page["items"]) == 2

    second_page = client.get(
        "/api/v1/invitations?page=2&page_size=2",
        headers=admin_headers,
    ).json()
    assert len(second_page["items"]) == 1

    # Sanity check that login still works for the admin after invitation operations.
    fresh = new_client()
    assert login(fresh, "admin@example.com", ADMIN_PASSWORD)["user"]["role"] == "admin"
