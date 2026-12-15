from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.db.session import get_session_factory
from app.models import Organization, RefreshSession, Role
from sqlalchemy import func, select, update

from tests.helpers import (
    ADMIN_PASSWORD,
    MANAGER_PASSWORD,
    VIEWER_PASSWORD,
    add_user_to_org,
    auth_headers,
    create_org_with_admin,
    login,
    setup_admin,
)


def test_setup_flow_and_status(client, new_client):
    status_response = client.get("/api/v1/auth/setup-status")
    assert status_response.status_code == 200
    assert status_response.json() == {"requires_setup": True}

    response = client.post(
        "/api/v1/auth/setup",
        json={
            "organization_name": "Acme Inc",
            "currency": "usd",
            "timezone": "UTC",
            "full_name": "Admin User",
            "email": "Admin@Example.COM",
            "password": ADMIN_PASSWORD,
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["email"] == "admin@example.com"
    assert body["user"]["role"] == "admin"
    assert body["user"]["organization_name"] == "Acme Inc"
    assert body["user"]["currency"] == "USD"
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 900
    assert body["access_token"]

    cookie_header = response.headers["set-cookie"]
    assert "stockflow_refresh=" in cookie_header
    assert "HttpOnly" in cookie_header
    assert "Path=/api/v1/auth" in cookie_header
    assert "SameSite=lax" in cookie_header
    assert "stockflow_refresh" in client.cookies

    me_response = client.get("/api/v1/auth/me", headers=auth_headers(body["access_token"]))
    assert me_response.status_code == 200
    assert me_response.json()["email"] == "admin@example.com"
    assert me_response.json()["organization_id"] == body["user"]["organization_id"]

    assert client.get("/api/v1/auth/setup-status").json() == {"requires_setup": False}

    second_client = new_client()
    second_response = second_client.post(
        "/api/v1/auth/setup",
        json={
            "organization_name": "Other Org",
            "full_name": "Other Admin",
            "email": "other@example.com",
            "password": ADMIN_PASSWORD,
        },
    )
    assert second_response.status_code == 409
    assert second_response.json()["error"]["code"] == "setup_completed"

    with get_session_factory()() as session:
        assert session.scalar(select(func.count()).select_from(Organization)) == 1


def test_login_refresh_logout_revokes_session(client, new_client):
    setup_admin(client)
    fresh = new_client()
    data = login(fresh, "admin@example.com", ADMIN_PASSWORD)
    token = data["access_token"]
    assert fresh.cookies.get("stockflow_refresh")

    me_response = fresh.get("/api/v1/auth/me", headers=auth_headers(token))
    assert me_response.status_code == 200

    refresh_response = fresh.post("/api/v1/auth/refresh")
    assert refresh_response.status_code == 200
    refreshed = refresh_response.json()
    assert refreshed["access_token"]
    assert (
        fresh.get(
            "/api/v1/auth/me",
            headers=auth_headers(refreshed["access_token"]),
        ).status_code
        == 200
    )

    logout_response = fresh.post("/api/v1/auth/logout")
    assert logout_response.status_code == 204
    assert fresh.cookies.get("stockflow_refresh") is None

    me_after_logout = fresh.get("/api/v1/auth/me", headers=auth_headers(token))
    assert me_after_logout.status_code == 401
    assert me_after_logout.json()["error"]["code"] == "session_expired"

    refresh_after_logout = fresh.post("/api/v1/auth/refresh")
    assert refresh_after_logout.status_code == 401
    assert refresh_after_logout.json()["error"]["code"] == "refresh_required"


def test_me_requires_authentication(client):
    setup_admin(client)
    client.cookies.clear()

    no_token = client.get("/api/v1/auth/me")
    assert no_token.status_code == 401
    assert no_token.json()["error"]["code"] == "not_authenticated"

    invalid_token = client.get("/api/v1/auth/me", headers=auth_headers("not-a-jwt"))
    assert invalid_token.status_code == 401
    assert invalid_token.json()["error"]["code"] == "invalid_token"

    assert client.get("/api/v1/auth/me", headers=auth_headers("")).status_code == 401


def test_refresh_origin_check_and_expired_session(client, new_client):
    setup_admin(client)
    fresh = new_client()
    login(fresh, "admin@example.com", ADMIN_PASSWORD)

    blocked = fresh.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://evil.example"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "csrf_origin_mismatch"

    allowed = fresh.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://localhost:5173"},
    )
    assert allowed.status_code == 200

    with get_session_factory()() as session:
        session.execute(
            update(RefreshSession).values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        session.commit()

    expired = fresh.post("/api/v1/auth/refresh")
    assert expired.status_code == 401
    assert expired.json()["error"]["code"] == "refresh_session_expired"


def test_login_errors_and_inactive_user(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    add_user_to_org(
        organization_id,
        "inactive@example.com",
        VIEWER_PASSWORD,
        Role.VIEWER,
        is_active=False,
    )
    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)

    fresh = new_client()
    wrong_password = fresh.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "WrongPassword123"},
    )
    assert wrong_password.status_code == 401
    assert wrong_password.json()["error"]["code"] == "invalid_credentials"

    unknown_email = fresh.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": ADMIN_PASSWORD},
    )
    assert unknown_email.status_code == 401
    assert unknown_email.json()["error"]["code"] == "invalid_credentials"

    inactive = fresh.post(
        "/api/v1/auth/login",
        json={"email": "inactive@example.com", "password": VIEWER_PASSWORD},
    )
    assert inactive.status_code == 403
    assert inactive.json()["error"]["code"] == "account_inactive"

    manager = login(fresh, "manager@example.com", MANAGER_PASSWORD)
    assert manager["user"]["role"] == "manager"


def test_change_password_revokes_other_sessions(client, new_client):
    admin = setup_admin(client)
    token_a = admin["access_token"]

    other_client = new_client()
    other_login = login(other_client, "admin@example.com", ADMIN_PASSWORD)
    token_b = other_login["access_token"]

    new_password = "NewAdminPass456!"
    changed = client.post(
        "/api/v1/auth/change-password",
        headers=auth_headers(token_a),
        json={"current_password": ADMIN_PASSWORD, "new_password": new_password},
    )
    assert changed.status_code == 204

    assert client.get("/api/v1/auth/me", headers=auth_headers(token_a)).status_code == 200
    assert client.post("/api/v1/auth/refresh").status_code == 200

    revoked_me = other_client.get("/api/v1/auth/me", headers=auth_headers(token_b))
    assert revoked_me.status_code == 401
    assert revoked_me.json()["error"]["code"] == "session_expired"

    revoked_refresh = other_client.post("/api/v1/auth/refresh")
    assert revoked_refresh.status_code == 401
    assert revoked_refresh.json()["error"]["code"] == "refresh_session_expired"

    old_login = other_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": ADMIN_PASSWORD},
    )
    assert old_login.status_code == 401

    new_login = login(other_client, "admin@example.com", new_password)
    assert new_login["access_token"]

    wrong_current = client.post(
        "/api/v1/auth/change-password",
        headers=auth_headers(token_a),
        json={"current_password": "NotThePassword123", "new_password": "AnotherPass789!"},
    )
    assert wrong_current.status_code == 400
    assert wrong_current.json()["error"]["code"] == "invalid_current_password"

    reused = client.post(
        "/api/v1/auth/change-password",
        headers=auth_headers(token_a),
        json={"current_password": new_password, "new_password": new_password},
    )
    assert reused.status_code == 400
    assert reused.json()["error"]["code"] == "password_reused"


def test_validation_errors_and_request_id(client):
    weak = client.post(
        "/api/v1/auth/setup",
        json={
            "organization_name": "Acme Inc",
            "full_name": "Admin User",
            "email": "admin@example.com",
            "password": "short",
        },
    )
    assert weak.status_code == 422
    error = weak.json()["error"]
    assert error["code"] == "validation_error"
    field_names = {field["field"] for field in error["details"]["fields"]}
    assert "password" in field_names

    extra = client.post(
        "/api/v1/auth/setup",
        json={
            "organization_name": "Acme Inc",
            "full_name": "Admin User",
            "email": "admin@example.com",
            "password": ADMIN_PASSWORD,
            "role": "admin",
        },
    )
    assert extra.status_code == 422

    not_found = client.get(
        "/api/v1/does-not-exist",
        headers={"X-Request-ID": "test-request-1"},
    )
    assert not_found.status_code == 404
    envelope = not_found.json()["error"]
    assert envelope["code"] == "not_found"
    assert envelope["request_id"] == "test-request-1"
    assert not_found.headers["X-Request-ID"] == "test-request-1"


def test_health_endpoints(client):
    assert client.get("/health").status_code == 200
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "connected"


def test_setup_requires_admin_membership_for_other_org_users(client, new_client):
    organization_id, _ = create_org_with_admin("Second Org", "second-admin@example.com")
    assert organization_id
    fresh = new_client()
    data = login(fresh, "second-admin@example.com", ADMIN_PASSWORD)
    me = fresh.get("/api/v1/auth/me", headers=auth_headers(data["access_token"]))
    assert me.status_code == 200
    assert me.json()["organization_name"] == "Second Org"
