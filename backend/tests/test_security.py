from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace

import jwt
import pytest
from app.core import middleware
from app.core.config import Settings, get_settings
from app.core.cookies import clear_refresh_cookie, set_refresh_cookie
from app.core.errors import register_exception_handlers
from app.core.middleware import RequestContextMiddleware
from app.core.security import ALGORITHM, AUDIENCE, ISSUER
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.responses import Response

from tests.helpers import (
    ADMIN_PASSWORD,
    VIEWER_PASSWORD,
    auth_headers,
    setup_admin,
)

DATABASE_URL = "postgresql+psycopg://stockflow:stockflow@localhost:5432/stockflow_test"
SECRET_KEY = "test-only-secret-key-0123456789abcdef"


def _settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "database_url": DATABASE_URL,
        "secret_key": SECRET_KEY,
        "environment": "test",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[arg-type]


def _probe_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)

    @app.get("/api/v1/ping")
    def ping() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/api/v1/boom")
    def boom() -> dict[str, bool]:
        raise RuntimeError("database password leaked")

    return app


def _bare_probe_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(RequestContextMiddleware)

    @app.get("/api/v1/boom")
    def boom() -> dict[str, bool]:
        raise RuntimeError("database password leaked")

    return app


def test_security_headers_on_success_and_error_responses(client):
    response = client.get("/api/v1/auth/setup-status", headers={"X-Request-ID": "req-123"})
    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req-123"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert response.headers["Permissions-Policy"] == "geolocation=(), microphone=(), camera=()"
    assert response.headers["Cache-Control"] == "no-store"
    assert "default-src 'none'" in response.headers["Content-Security-Policy"]
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert "Strict-Transport-Security" not in response.headers

    bad_request_id = client.get(
        "/api/v1/does-not-exist",
        headers={"X-Request-ID": "bad id with spaces"},
    )
    assert bad_request_id.status_code == 404
    generated_id = bad_request_id.headers["X-Request-ID"]
    assert generated_id != "bad id with spaces"
    assert bad_request_id.json()["error"]["request_id"] == generated_id
    assert all(char.isalnum() or char in "-_.:" for char in generated_id)
    assert bad_request_id.headers["X-Content-Type-Options"] == "nosniff"
    assert bad_request_id.headers["Cache-Control"] == "no-store"


def test_hsts_is_only_added_in_production(monkeypatch):
    monkeypatch.setattr(
        middleware,
        "get_settings",
        lambda: SimpleNamespace(environment="production"),
    )
    with TestClient(_probe_app()) as production_client:
        production_response = production_client.get("/api/v1/ping")
        assert (
            production_response.headers["Strict-Transport-Security"]
            == "max-age=31536000; includeSubDomains"
        )

    monkeypatch.setattr(
        middleware,
        "get_settings",
        lambda: SimpleNamespace(environment="development"),
    )
    with TestClient(_probe_app()) as development_client:
        development_response = development_client.get("/api/v1/ping")
        assert "Strict-Transport-Security" not in development_response.headers


def test_database_url_normalizes_managed_postgres_schemes():
    assert (
        _settings(database_url="postgresql://user:pass@host/db").database_url
        == "postgresql+psycopg://user:pass@host/db"
    )
    assert (
        _settings(database_url="postgres://user:pass@host/db").database_url
        == "postgresql+psycopg://user:pass@host/db"
    )
    assert (
        _settings(database_url="postgresql+psycopg://user:pass@host/db").database_url
        == "postgresql+psycopg://user:pass@host/db"
    )

    with pytest.raises(ValidationError):
        _settings(database_url="mysql://user:pass@host/db")


def test_cookie_auth_endpoints_reject_untrusted_origin(client, new_client):
    untrusted = {"Origin": "http://evil.example"}
    trusted = {"Origin": "http://localhost:5173"}

    setup_payload = {
        "organization_name": "Acme Inc",
        "full_name": "Admin User",
        "email": "admin@example.com",
        "password": ADMIN_PASSWORD,
    }
    blocked_setup = client.post("/api/v1/auth/setup", headers=untrusted, json=setup_payload)
    assert blocked_setup.status_code == 403
    assert blocked_setup.json()["error"]["code"] == "csrf_origin_mismatch"
    assert client.get("/api/v1/auth/setup-status").json() == {"requires_setup": True}

    admin = setup_admin(client)
    admin_headers = auth_headers(admin["access_token"])

    blocked_login_client = new_client()
    blocked_login = blocked_login_client.post(
        "/api/v1/auth/login",
        headers=untrusted,
        json={"email": "admin@example.com", "password": ADMIN_PASSWORD},
    )
    assert blocked_login.status_code == 403
    assert blocked_login.json()["error"]["code"] == "csrf_origin_mismatch"
    assert "stockflow_refresh" not in blocked_login_client.cookies

    invitation = client.post(
        "/api/v1/invitations",
        headers=admin_headers,
        json={"email": "viewer@example.com", "role": "viewer"},
    )
    assert invitation.status_code == 201
    invite_token = invitation.json()["accept_url"].rsplit("/", 1)[-1]

    invitee_client = new_client()
    accept_payload = {
        "token": invite_token,
        "full_name": "New Viewer",
        "password": VIEWER_PASSWORD,
    }
    blocked_accept = invitee_client.post(
        "/api/v1/auth/accept-invitation",
        headers=untrusted,
        json=accept_payload,
    )
    assert blocked_accept.status_code == 403
    assert blocked_accept.json()["error"]["code"] == "csrf_origin_mismatch"
    assert "stockflow_refresh" not in invitee_client.cookies

    accepted = invitee_client.post(
        "/api/v1/auth/accept-invitation",
        headers=trusted,
        json=accept_payload,
    )
    assert accepted.status_code == 201

    blocked_logout = invitee_client.post("/api/v1/auth/logout", headers=untrusted)
    assert blocked_logout.status_code == 403
    assert invitee_client.post("/api/v1/auth/refresh", headers=trusted).status_code == 200

    allowed_logout = invitee_client.post("/api/v1/auth/logout", headers=trusted)
    assert allowed_logout.status_code == 204
    assert invitee_client.post("/api/v1/auth/refresh", headers=trusted).status_code == 401


def test_refresh_cookie_flags_and_production_configuration():
    secure_settings = _settings(cookie_secure=True)

    response = Response()
    set_refresh_cookie(response, "raw-refresh-token", secure_settings)
    header = response.headers["set-cookie"]
    assert "stockflow_refresh=raw-refresh-token" in header
    assert "HttpOnly" in header
    assert "Secure" in header
    assert "SameSite=lax" in header
    assert "Path=/api/v1/auth" in header
    assert f"Max-Age={7 * 24 * 60 * 60}" in header

    cleared = Response()
    clear_refresh_cookie(cleared, secure_settings)
    clear_header = cleared.headers["set-cookie"]
    assert "Max-Age=0" in clear_header
    assert "Secure" in clear_header
    assert "HttpOnly" in clear_header

    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        _settings(environment="production", cookie_secure=False)
    assert _settings(environment="production", cookie_secure=True).cookie_secure is True

    with pytest.raises(ValidationError, match="SECRET_KEY"):
        _settings(secret_key="change-me-change-me-change-me-change-me")


def test_access_tokens_reject_tampering_expiry_and_wrong_type(client):
    admin = setup_admin(client)
    settings = get_settings()
    header, payload, signature = admin["access_token"].split(".")
    tampered = f"{header}.{payload}.{signature[:-2]}xx"
    tampered_response = client.get("/api/v1/auth/me", headers=auth_headers(tampered))
    assert tampered_response.status_code == 401
    assert tampered_response.json()["error"]["code"] == "invalid_token"

    now = int(datetime.now(UTC).timestamp())
    claims = {
        "sub": admin["user"]["id"],
        "sid": "00000000-0000-0000-0000-000000000000",
        "type": "access",
        "iss": ISSUER,
        "aud": AUDIENCE,
        "iat": now,
        "exp": now + 900,
        "jti": "security-test",
    }
    wrong_secret = jwt.encode(claims, "w" * 40, algorithm=ALGORITHM)
    wrong_type = jwt.encode({**claims, "type": "refresh"}, settings.secret_key, algorithm=ALGORITHM)
    expired = jwt.encode(
        {**claims, "iat": now - 3600, "exp": now - 60},
        settings.secret_key,
        algorithm=ALGORITHM,
    )
    for token in (wrong_secret, wrong_type, expired):
        response = client.get("/api/v1/auth/me", headers=auth_headers(token))
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "invalid_token"


def test_unhandled_errors_return_generic_envelope():
    with TestClient(_probe_app(), raise_server_exceptions=False) as probe_client:
        response = probe_client.get("/api/v1/boom", headers={"X-Request-ID": "boom-1"})
        assert response.status_code == 500
        assert "database password leaked" not in response.text
        body = response.json()["error"]
        assert body["code"] == "internal_error"
        assert body["message"] == "An internal server error occurred"
        assert body["request_id"] == "boom-1"
        assert response.headers["X-Request-ID"] == "boom-1"
        assert response.headers["Cache-Control"] == "no-store"


def test_middleware_sanitizes_unhandled_errors_without_handler():
    with TestClient(_bare_probe_app(), raise_server_exceptions=False) as probe_client:
        response = probe_client.get("/api/v1/boom", headers={"X-Request-ID": "bare-1"})
        assert response.status_code == 500
        assert "database password leaked" not in response.text
        body = response.json()["error"]
        assert body["code"] == "internal_error"
        assert body["message"] == "An internal server error occurred"
        assert body["request_id"] == "bare-1"
        assert response.headers["X-Request-ID"] == "bare-1"
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["Cache-Control"] == "no-store"


def test_cors_allows_only_configured_origins(client):
    allowed = client.get(
        "/api/v1/auth/setup-status",
        headers={"Origin": "http://localhost:5173"},
    )
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"

    blocked = client.get(
        "/api/v1/auth/setup-status",
        headers={"Origin": "http://evil.example"},
    )
    assert "access-control-allow-origin" not in blocked.headers
    preflight = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "http://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert preflight.status_code == 400
    assert "access-control-allow-origin" not in preflight.headers
