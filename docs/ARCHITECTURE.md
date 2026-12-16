# StockFlow Architecture

## 1. Scope

StockFlow v1 is a single-organization inventory management system with multiple users and three roles: Admin, Manager, Viewer. It manages products, categories, suppliers, stock movements, low-stock alerts, dashboard metrics, reports, and CSV import/export.

Explicit non-goals for v1: billing, subscriptions, multi-warehouse, purchase orders, mobile apps, barcode camera scanning, AI, email delivery, and multi-organization switching.

## 2. System shape

```
React SPA (Vite)
    │  HTTPS, REST JSON
    ▼
Nginx (production) / Vite proxy (development)
    │  /api/v1
    ▼
FastAPI application
    ├── API routes (thin)
    ├── Services (business rules, transactions)
    ├── Repositories (complex read queries)
    └── SQLAlchemy 2.0 (sync)
            │
            ▼
      PostgreSQL 17
```

The frontend and backend are separate deployable units. In development, Vite proxies `/api` to FastAPI. In production, nginx serves the SPA and proxies `/api` so cookies remain same-origin.

## 3. Backend layering

- **API routes** parse/validate requests, call services, and return response schemas. No business rules in routes.
- **Services** own transactions, authorization-sensitive mutations, stock invariants, CSV import, and report assembly.
- **Repositories** are used only where query composition is substantial: product list filters, movement history, dashboard/report aggregates.
- **Models** are SQLAlchemy 2.0 declarative models with explicit constraints.
- **Schemas** are Pydantic 2 request/response models. Request schemas use `extra="forbid"`.
- **Core** contains configuration, security, error types, pagination, and logging.
- **Alembic** owns schema changes. The initial migration includes constraints, indexes, and the stock-movement immutability trigger.

Synchronous SQLAlchemy is intentional: inventory changes are transactional and low-volume, and sync sessions make row locking and integration tests simpler and less error-prone. FastAPI runs sync endpoints in a threadpool.

## 4. Authentication and sessions

- Passwords are hashed with Argon2id using `pwdlib`.
- Access tokens are JWTs with a 15-minute lifetime. They are returned in JSON and held only in frontend memory.
- Refresh tokens are opaque random values with a 7-day lifetime. The raw token is stored in an `HttpOnly; Secure; SameSite=Lax` cookie; only its SHA-256 hash is stored in `refresh_sessions`.
- Refresh tokens are not rotated on every refresh. This avoids races between browser tabs. A new session is created at login; sessions are revoked on logout, password change, and user deactivation.
- Access JWT contains `sub` (user id), `sid` (refresh session id), `type`, `exp`, `iat`, and `jti`. Organization and role are loaded from the database on every request so permission changes apply immediately.
- Login is blocked for inactive users. Refresh and logout validate the stored session, expiry, and revocation state.
- The first-run setup endpoint creates the organization and its first Admin only when no organization exists. Afterwards, users join through Admin-issued invitations. There is no public self-registration.
- Invitation and refresh tokens are stored only as hashes. Invitation links are displayed once to the Admin and are not emailed in v1.

## 5. Tenancy and authorization

- Every tenant table has `organization_id`.
- The authenticated user's organization comes from `memberships`, never from request input.
- Every query and mutation filters by the current organization. Cross-organization IDs return `404`.
- `unique(user_id)` on memberships enforces one organization per user in v1. This can be relaxed for future multi-organization support.
- Backend dependencies:
  - `get_current_user` — valid access token + active user.
  - `get_current_membership` — organization and role.
  - `require_roles(...)` — endpoint-level role check.
- Role rules:
  - Admin: all resources, organization settings, users, invitations.
  - Manager: products, categories, suppliers, stock movements, imports, exports, reports.
  - Viewer: read-only lists/details/reports and CSV export.
- The frontend hides forbidden actions, but the backend is the authority.

## 6. Inventory invariants

- `products.quantity` is a cached current balance. It is mutated only by `StockService`.
- Product edit requests cannot include or change quantity. Product creation and CSV import may include an initial quantity, which creates a `stock_in` movement in the same transaction.
- Stock operations run in one database transaction:
  1. `SELECT product ... FOR UPDATE` scoped to the organization.
  2. Validate type and quantity.
  3. Compute previous/new balance.
  4. Reject negative results with `409 insufficient_stock`.
  5. Insert the immutable stock movement with user, previous quantity, new quantity, reason, notes, and supplier snapshot for stock-in.
  6. Update the product balance and commit.
- Movement types:
  - `in`: `new = previous + quantity`
  - `out`: `new = previous - quantity`
  - `adjustment`: the user enters the counted quantity; `new = counted`, `quantity = abs(new - previous)`, and no-op adjustments are rejected.
- Database CHECK constraints mirror these invariants. A trigger blocks UPDATE and DELETE on `stock_movements`.
- Products are archived, not hard-deleted. Archiving is blocked while quantity is greater than zero. Categories and suppliers are deleted only when not referenced.

## 7. API conventions

- Base path: `/api/v1`.
- JSON in/out; decimal fields are serialized as strings.
- Pagination: `page` (1-based), `page_size` (default 20, maximum 100).
- List response: `{ items, total, page, page_size, pages }`.
- Sorting is whitelisted per endpoint; invalid fields return `422`.
- Error envelope:

```json
{
  "error": {
    "code": "insufficient_stock",
    "message": "Not enough stock",
    "details": { "available": 5 },
    "request_id": "..."
  }
}
```

- Status codes: `400`, `401`, `403`, `404`, `409`, `422`, `500`.
- OpenAPI documentation is available at `/docs` and `/redoc`; the OpenAPI schema is used to generate frontend types.
- Request ID middleware adds/propagates `X-Request-ID` and includes it in logs and errors.

## 8. Frontend architecture

- React 19 + TypeScript + Vite.
- React Router for route-level code splitting and protected routes.
- TanStack Query for server state. No global Redux store.
- React Hook Form + Zod for forms; server field errors are mapped back into forms.
- A single typed API client handles auth headers, refresh-on-401 (single flight), query serialization, and typed errors.
- OpenAPI-generated types in `src/types/api.ts`; feature services wrap the client.
- URL search params preserve list filters, sorting, and pagination.
- Route guards: `RequireAuth`, `RequireRole`; role checks in UI are convenience only.
- Layout: sidebar, topbar, breadcrumbs, global search command palette, notifications popover, user menu, theme toggle.
- Theme: dark graphite + purple accent by default, plus a polished light theme; CSS variables via shadcn/ui.
- Interaction patterns:
  - Full pages for product create/edit/detail.
  - Sheet for stock movement entry.
  - Dialogs/sheets for category, supplier, invitation, and import flows.
  - AlertDialog for destructive actions.
  - Skeletons, empty states, error states, toasts, tooltips.
- Notifications are derived from real low-stock/out-of-stock data, not fabricated activity.

## 9. Security

- No secrets in the frontend or repository. `.env` is gitignored; `.env.example` contains placeholders only.
- Parameterized SQLAlchemy queries; no raw string interpolation. Sort fields use explicit allowlists.
- Pydantic validation on every write; `extra="forbid"`.
- Argon2id password hashing; password change revokes other sessions.
- Refresh cookie is HttpOnly, Secure in production, SameSite=Lax; setup, login, accept-invitation, refresh, and logout validate the Origin header against the allow-list.
- CORS restricted to configured origins with credentials.
- API responses include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`, and a restrictive CSP; HSTS is emitted in production. Unhandled errors return a generic request-ID envelope.
- Static SPA security headers (CSP/HSTS) are configured at the reverse proxy in production.
- CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@` prefixes).
- CSV import limits file size, row count, and accepted encoding; all rows are validated before any write.
- Important events are logged without passwords, tokens, or full CSV contents.
- Rate limiting is deferred to the reverse proxy/edge in v1.

## 10. Testing and quality gates

- Backend integration tests run against a real PostgreSQL test database. Tests cover auth, roles, tenancy isolation, products, categories, suppliers, stock movements, negative stock, concurrency, CSV, and report math.
- Frontend unit/component tests use Vitest and Testing Library.
- Playwright covers one critical end-to-end flow.
- Every phase runs:
  - `ruff check`, `mypy app`, `pytest`
  - `tsc --noEmit`, ESLint, `vitest run`, `npm run build`
- No feature is declared complete without command output proving the checks pass.

## 11. Deployment

- Docker Compose (`docker-compose.yml`): PostgreSQL 17 with named volume `postgres_data` (no published port), FastAPI backend (internal `expose: 8000`), and nginx `web` serving the built SPA and proxying `/api/` same-origin. Only `web` publishes a host port, bound to `127.0.0.1:8080` by default behind a TLS reverse proxy. See [DEPLOYMENT.md](DEPLOYMENT.md).
- Backend entrypoint runs `alembic upgrade head` before Uvicorn starts (`RUN_MIGRATIONS=true` by default).
- Backend runs as a non-root `stockflow` user with a `/health/ready` DB-checking healthcheck; `db` has `pg_isready`; `web` has `/healthz`; Compose startup waits on healthy dependencies.
- Nginx serves SPA routes via `/index.html` fallback, hashed `/assets/` long-lived caching, no-cache app routes, client/request-ID/proto forwarding to FastAPI, and security headers including HSTS and a strict CSP (`script-src 'self'`, styles allowed inline for Radix/Recharts; theme bootstrap is external `/theme-init.js`).
- Local development uses native PostgreSQL and two dev servers; Docker is used for deployment packaging and end-to-end verification when available.
- Backups use `pg_dump -Fc`, `docker compose cp`, and `pg_restore` as documented in the deployment guide; volume-level snapshots require stopping `db`.
