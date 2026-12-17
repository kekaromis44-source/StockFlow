# Security Review - Phase 6

Date: 2026-12-16

This review covered the FastAPI backend and the authenticated frontend API client: organization isolation (tenancy), RBAC, access/refresh tokens, cookies, CSRF/Origin checks, CORS, security headers, CSV handling, and error leakage. Findings were verified with automated tests against the real PostgreSQL test database.

## Summary

| Area | Status | Evidence |
|---|---|---|
| Organization isolation | Verified | Every route passes `context.organization.id`; services/repositories filter by it. Existing tests cover users, invitations, organization, products, categories, suppliers, reports, movements, and cross-org filters. |
| RBAC | Verified | `AdminContext` / `ManagerContext` dependencies; Admin/Manager/Viewer role matrix and per-route permission tests. Backend remains authoritative; UI hiding is not treated as authorization. |
| Passwords | Verified | Argon2id via `pwdlib`; unknown-email login verifies against a dummy hash to reduce timing differences; password change revokes other sessions. |
| Access tokens | Verified | HS256 JWT with issuer, audience, type, expiry, `sub`, and `sid`; validated against the DB session and active user on every request. Tampering, expiry, wrong secret, and wrong token type are rejected with `invalid_token`. |
| Refresh tokens | Verified | Opaque random token; only SHA-256 hash stored; `HttpOnly`, `Secure` in production, `SameSite=Lax`, path `/api/v1/auth`; revoked on logout/password change and expiry checked. |
| CSRF / Origin | Fixed | Origin allow-list enforced on all endpoints that set or use the refresh cookie: setup, login, accept-invitation, refresh, logout. CORS allows only configured origins. |
| Security headers | Fixed | All responses: request ID, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. API responses: `Cache-Control: no-store` and restrictive CSP. Production: HSTS. |
| Error leakage | Fixed | Validation, HTTP, DB integrity, SQLAlchemy, and unexpected exceptions return the structured error envelope with a request ID and generic 500 message; no internal exception text or secrets. Middleware also sanitizes unhandled errors without a handler. |
| CSV import/export | Verified | UTF-8 BOM, formula-injection neutralization (`=`, `+`, `-`, `@`), file/row/encoding limits, atomic import rollback, and export scope/role checks covered by existing CSV tests. |
| Configuration | Verified | Production requires `COOKIE_SECURE=true`; weak/placeholder `SECRET_KEY` rejected; database URLs must use PostgreSQL; secrets remain in gitignored `.env` files. |
| Test client dependency | Fixed | Replaced `httpx` dev dependency with `httpx2` for Starlette's TestClient; deprecation warning is gone. |

## Changes made in Phase 6

1. **Origin checks on cookie-setting endpoints** (`backend/app/api/v1/auth.py`)
   - `setup`, `login`, and `accept-invitation` now call `_ensure_trusted_origin` before issuing a refresh cookie, matching `refresh` and `logout`.
   - Untrusted `Origin` values return `403 csrf_origin_mismatch` without setting a cookie.

2. **API security headers** (`backend/app/core/middleware.py`)
   - API paths (`/api/`) receive `Cache-Control: no-store` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains` is emitted only when `ENVIRONMENT=production`.

3. **Fallback error sanitization** (`backend/app/core/middleware.py`)
   - If an unhandled exception escapes past the exception handlers, the middleware logs it and returns a generic `500 internal_error` envelope with the request ID when the response has not started.

4. **Refresh failure body handling** (`frontend/src/lib/api-client.ts`)
   - A non-OK refresh response now drains its body before returning `null`, so browsers complete the request cleanly rather than leaving a pending network request. Regression test added.

5. **Test dependency cleanup** (`backend/pyproject.toml`)
   - Dev dependency `httpx>=0.28,<1.0` replaced with `httpx2>=2.18,<3.0`. `pytest` now passes without the Starlette deprecation warning.

## New security tests

`backend/tests/test_security.py` (8 tests):

- Headers on success and error responses, request ID validation, `no-store`, API CSP; no HSTS outside production.
- Production-only HSTS behavior.
- Untrusted Origin rejection for setup, login, accept-invitation, logout (and refresh); blocked attempts set no cookie and leave sessions valid.
- Refresh cookie flags, clearing cookie, production `COOKIE_SECURE` requirement, weak `SECRET_KEY` rejection.
- Access token tampering, wrong signing key, wrong token type, and expiry.
- Unhandled errors through the exception handler and through the middleware fallback return generic envelopes.
- CORS allows configured origins and rejects unconfigured origins/preflights.

Combined with existing auth, invitation, role, tenancy, CSV, stock, and report isolation tests, the backend suite is 64 tests at 95% coverage.

## Residual risks and accepted trade-offs

- **Refresh token rotation**: not implemented in v1 (ADR-004). A stolen refresh token remains valid until expiry or explicit revocation. Rotation with reuse detection is a future hardening step.
- **Login rate limiting / lockout**: deferred to the reverse proxy/edge in v1. Application logs record failed logins without passwords.
- **Missing Origin header**: cookie-auth endpoints allow requests without an `Origin` header for non-browser clients; browsers send `Origin` on cross-site requests and the cookie is `SameSite=Lax`. Data APIs require a Bearer token, which is not automatically attached by browsers.
- **Frontend static headers**: resolved in Phase 7 — `frontend/nginx.conf` now sends HSTS and a strict CSP (`script-src 'self'`, with the theme bootstrap moved to external `/theme-init.js`) plus frame/content-type/referrer/permissions headers for the SPA. Verified in Chromium through a local nginx-equivalent preview and then against the real Compose nginx container (headers, SPA fallback, `/api/` proxy, strict CSP). See [DEPLOYMENT.md](DEPLOYMENT.md) and [PHASE7_REPORT.md](PHASE7_REPORT.md).
- **Password recovery**: out of scope for v1; admins manage access by invitations and deactivation.
