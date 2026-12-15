# Phase 2 Report — Backend Foundation

Date: 2026-12-15

## Delivered

- FastAPI application factory with CORS, request-ID/security-header middleware, JSON logging, and structured error envelope.
- Settings via pydantic-settings with `.env` loading, secret validation, and production cookie guard.
- SQLAlchemy 2.0 models for all Phase 1 entities: Organization, User, Membership, Invitation, RefreshSession, Category, Supplier, Product, StockMovement.
- Alembic initial migration `3b5614b6894d` with CHECK constraints, functional/partial unique indexes, foreign keys, and the `trg_stock_movements_immutable` trigger.
- Authentication: setup-status, first-run setup, login, refresh, logout, me, change-password, accept-invitation.
- Admin user management: list (search, role, active filters, pagination), update name/role/status, last-admin protection, session revocation on deactivation.
- Invitations: create with one-time link, list pending, revoke, accept with automatic login.
- Organization profile: read for authenticated users, update name/currency/timezone for Admin only.
- RBAC dependencies (`CurrentContext`, `AdminContext`) and organization scoping on every query.
- 35 backend tests against the real `stockflow_test` PostgreSQL database.

## API endpoints

| Method | Path | Access |
|---|---|---|
| GET | `/api/v1/auth/setup-status` | Public |
| POST | `/api/v1/auth/setup` | Public only before first setup |
| POST | `/api/v1/auth/login` | Public |
| POST | `/api/v1/auth/refresh` | Refresh cookie + trusted Origin |
| POST | `/api/v1/auth/logout` | Refresh cookie + trusted Origin |
| GET | `/api/v1/auth/me` | Authenticated |
| POST | `/api/v1/auth/change-password` | Authenticated |
| POST | `/api/v1/auth/accept-invitation` | Public with invitation token |
| GET | `/api/v1/users` | Admin |
| PATCH | `/api/v1/users/{user_id}` | Admin |
| GET | `/api/v1/invitations` | Admin |
| POST | `/api/v1/invitations` | Admin |
| DELETE | `/api/v1/invitations/{invitation_id}` | Admin |
| GET | `/api/v1/organization` | Authenticated |
| PATCH | `/api/v1/organization` | Admin |
| GET | `/health`, `/health/ready` | Public probes |

## Security behavior

- Passwords use Argon2id; password policy requires 10+ characters with at least one letter and one digit.
- Access tokens are 15-minute JWTs. Each request validates the token and the linked refresh session, so logout, password change, and deactivation take effect immediately.
- Refresh tokens are opaque, stored only as SHA-256 hashes in `refresh_sessions`, and delivered in an HttpOnly/SameSite=Lax cookie scoped to `/api/v1/auth`.
- Refresh and logout validate the `Origin` header against configured CORS origins.
- Setup is serialized with a PostgreSQL transaction advisory lock and is rejected after the first organization exists.
- Admin membership changes are serialized with an advisory lock. The last active Admin cannot be demoted; users cannot deactivate themselves; the last Admin cannot be demoted by themselves.
- Cross-organization user/invitation IDs return `404`.
- Error responses use the documented envelope with `request_id`; validation errors include field-level details.
- Stock movement UPDATE/DELETE is blocked by a PostgreSQL trigger at the database level.

## Verification results

| Check | Result |
|---|---|
| `pytest -q` | 35 passed |
| `pytest --cov=app` | 95% coverage (1222 statements, 59 missed) |
| `ruff check .` | passed |
| `mypy app` | passed, 48 source files |
| `alembic upgrade head` / `downgrade base` / `upgrade head` | passed |
| `alembic check` | No new upgrade operations detected |
| `pip check` | No broken requirements found |
| Live uvicorn smoke | `/health` ok, `/health/ready` ready/connected, `/docs` 200, 15 OpenAPI paths, HTTPBearer scheme |
| Frontend build | passed (unchanged Phase 1 shell) |

Test groups: setup/auth/sessions (9), users and roles (5), invitations (6), organization settings (10 including validation matrix), organization isolation (1), schema constraints and trigger (3), database environment smoke (1).

## Notes

- Refresh tokens are intentionally not rotated on every refresh (see ADR-004). Logout, password change, and deactivation revoke sessions immediately.
- `last_used_at` was added to `refresh_sessions` and documented.
- TestClient emits a third-party warning about `httpx` vs `httpx2`; it does not affect test results and can be revisited during Phase 6 dependency cleanup.
- `pg_trgm` is available in PostgreSQL but not yet used by indexes.
- The frontend remains the minimal Phase 1 shell; real UI work starts in Phase 4.

## Next

Phase 3 — Core inventory backend: categories, suppliers, products, stock movements with row-level locking, alerts, dashboard aggregates, and CSV import/export.
