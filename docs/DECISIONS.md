# Architecture Decisions

## ADR-001 — Synchronous SQLAlchemy 2.0

**Context:** Inventory writes require row locks and atomic transactions; expected volume is small-business scale.

**Decision:** Use synchronous SQLAlchemy sessions with FastAPI sync endpoints.

**Consequences:** Simpler transaction handling and tests; no async session/greenlet pitfalls. FastAPI runs sync endpoints in a threadpool. Can migrate to async later if scale requires it.

## ADR-002 — Single organization with membership table

**Context:** v1 supports one workspace with multiple users and roles.

**Decision:** Keep `organizations`, `users`, and `memberships`. Enforce one membership per user with `unique(user_id)`.

**Consequences:** Organization scoping is explicit and future multi-organization support only requires relaxing the unique constraint and adding workspace switching.

## ADR-003 — Invite-only users after first-run setup

**Context:** Public self-registration into a single workspace would let anyone join an organization.

**Decision:** The first setup creates the organization and Admin. All later users join through Admin-issued invitation links. No email delivery in v1; the Admin copies the link.

**Consequences:** Secure onboarding without an email provider. Password reset by email is out of scope; Admin can deactivate users and issue new invitations for new accounts.

## ADR-004 — In-memory access JWT + opaque HttpOnly refresh cookie

**Context:** Avoid tokens in localStorage and avoid multi-tab refresh races.

**Decision:** Access JWT lives only in frontend memory. Refresh token is an opaque random value in an HttpOnly/Secure/SameSite=Lax cookie; only its hash is stored in PostgreSQL. Refresh tokens are not rotated on every refresh.

**Consequences:** XSS cannot read the refresh token; CSRF exposure is limited to refresh/logout and mitigated with SameSite and Origin checks. A stolen refresh token remains valid until expiry/revocation, which is an accepted v1 trade-off. Rotation with a grace window can be added later.

## ADR-005 — UUID identifiers and Decimal money

**Context:** Avoid ID enumeration and floating-point money errors.

**Decision:** UUID primary keys; `numeric(12,2)` in PostgreSQL and Python `Decimal`; decimal API fields are strings.

**Consequences:** Slightly larger indexes, but safer public IDs and exact money arithmetic. Frontend formats values with `Intl.NumberFormat`.

## ADR-006 — Archive products; restrict category/supplier deletion

**Context:** Deleting products with movement history would destroy audit data.

**Decision:** Products are soft-deleted via `archived_at`; archiving is blocked while stock remains. Categories and suppliers can be deleted only when unreferenced. Stock movements are immutable.

**Consequences:** History stays intact. Archiving with stock requires a stock-out/adjustment first. Users may need to restore archived products instead of recreating them.

## ADR-007 — Stock movement semantics and immutability

**Context:** Quantity must never change without a recorded operation, and overselling must be impossible.

**Decision:** Movement types are `in`, `out`, `adjustment`. `quantity` is the positive magnitude; `previous_quantity` and `new_quantity` are stored. Adjustments use a counted target quantity; the backend computes the delta. Stock operations lock the product row inside a transaction. A database trigger blocks UPDATE/DELETE on movements.

**Consequences:** Clear audit trail and strong integrity. Corrections are made by creating a new adjustment, never by editing history.

## ADR-008 — CSV import creates products only

**Context:** Importing quantities must not bypass stock movement history.

**Decision:** CSV import creates new products. Categories/suppliers must already exist. Non-zero initial quantities create `stock_in` movements with reason `CSV import`. The whole import is atomic; any validation error aborts all writes.

**Consequences:** Safe, predictable imports. Updating existing products by SKU is deferred. Users receive row-level errors and can fix the file and retry.

## ADR-009 — Derived notifications, no notification table

**Context:** v1 needs a notifications UI without building a messaging system.

**Decision:** The bell shows real low-stock/out-of-stock counts and items from the alerts API. No read/unread state and no email/push.

**Consequences:** No fake notifications or extra persistence. A full notification system can be added later.

## ADR-010 — Frontend stack and design direction

**Context:** The UI must feel like a commercial SaaS product, with both themes and responsive behavior.

**Decision:** React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Lucide, Recharts, React Router, TanStack Query, React Hook Form, Zod. Dark graphite surfaces with a restrained purple accent; no glassmorphism or decorative gradients.

**Consequences:** Components are owned in the repository and easy to customize. Tailwind/shadcn versions are pinned and verified by the production build.

## ADR-011 — Single-host Docker Compose deployment

**Context:** StockFlow v1 needs reproducible self-hosted deployment without adding an orchestration platform or external dependencies.

**Decision:** Ship a three-service Compose stack: PostgreSQL 17 with a named volume, FastAPI built from `backend/Dockerfile` running as a non-root user with migrations applied in the entrypoint, and nginx built from `frontend/Dockerfile` serving the production SPA on one origin and proxying `/api/`. Only the web port is published (loopback by default behind a TLS reverse proxy). Security headers/CSP live in nginx; the theme bootstrap is an external file so `script-src 'self'` works. Compose waits on healthchecks (`pg_isready`, `/health/ready`, `/healthz`).

**Consequences:** Simple, portable deployment with same-origin cookies and no CORS complexity in production. Scaling beyond one host/backend replica requires moving migrations out of container start (set `RUN_MIGRATIONS=false` and coordinate separately) and externalizing session rate limiting. Runtime verification was completed locally with Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1): build, migrations, healthchecks, nginx proxy/headers, volume persistence, Playwright E2E, and backup/restore all passed.
