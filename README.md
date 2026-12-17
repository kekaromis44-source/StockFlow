# StockFlow — Inventory Management System

StockFlow is a commercial-style inventory management system for small shops, online stores, and local businesses. It combines a React SPA with a FastAPI REST backend and PostgreSQL.

**Status:** Phase 7 complete — StockFlow includes live reports for inventory valuation, stock flow over time, and movement history with date/category/product filters and CSV exports. The React SPA covers auth/setup/invitations, the role-aware app shell, dashboard, products, categories, suppliers, stock movements, alerts, reports, and settings. Phase 6 added frontend component tests, Playwright real-app verification, security review and hardening, URL-persisted state, accessibility/responsive fixes, and invite-revoke confirmation. Phase 7 adds Docker Compose deployment packaging: backend/frontend Dockerfiles, migration-on-start, nginx SPA/API proxy with strict security headers, healthchecks, PostgreSQL volume, and backup/restore documentation. See [docs/PHASE7_REPORT.md](docs/PHASE7_REPORT.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The Compose stack was runtime-verified with Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1): image builds, migrations-on-start, healthchecks, nginx SPA/API proxy with strict headers/CSP, volume persistence across `down`/`up -d`, both Playwright E2E scripts against `http://localhost:8080`, and `pg_dump`/`pg_restore` backup round-trip all passed.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Lucide, Recharts, React Router, TanStack Query, React Hook Form, Zod |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2.0 (sync), Pydantic 2, Alembic |
| Database | PostgreSQL 17 |
| Auth | Argon2id, short-lived JWT access token in memory, opaque HttpOnly refresh cookie |
| Testing | pytest + real PostgreSQL (64 integration tests, 95% coverage), Vitest + Testing Library (46 frontend tests), Python Playwright E2E scripts |
| Deployment | Docker Compose: PostgreSQL 17 + FastAPI + nginx (production SPA + `/api` proxy) |

## Roles

- **Admin** — full access, organization settings, users, invitations.
- **Manager** — products, categories, suppliers, stock movements, imports, reports.
- **Viewer** — read-only access to data and reports, including CSV export.

The backend enforces every permission and scopes every query to the current user's organization. Hiding UI actions is not treated as authorization.

## Repository layout

```
backend/          FastAPI application, models, services, Alembic, tests
frontend/         React SPA
docs/             Architecture, database, decisions, plan, deployment
scripts/          Playwright E2E verification scripts
docker-compose.yml  PostgreSQL + backend + nginx stack
.env.example      Deployment/Compose variables
```

## Documentation

- [Agent guide (AGENTS.md)](AGENTS.md)
- [Local setup](docs/SETUP.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE.md)
- [Implementation plan](docs/PLAN.md)
- [Architecture decisions](docs/DECISIONS.md)
- [Phase 1 report](docs/PHASE1_REPORT.md)
- [Phase 2 report](docs/PHASE2_REPORT.md)
- [Phase 3 report](docs/PHASE3_REPORT.md)
- [Phase 4 report](docs/PHASE4_REPORT.md)
- [Phase 5 report](docs/PHASE5_REPORT.md)
- [Phase 6 report](docs/PHASE6_REPORT.md)
- [Phase 7 report](docs/PHASE7_REPORT.md)
- [Security review](docs/SECURITY_REVIEW.md)
- [Skills-based quality audit](docs/QUALITY_AUDIT.md)

## Verified local environment

- Python 3.13.17, PostgreSQL 17.12, Node.js 24.22.1, npm 11.19.1
- Local databases `stockflow` and `stockflow_test` are created and reachable through SQLAlchemy.
- Backend dependencies are installed in `backend/.venv`; `ruff`, `mypy`, and **64 backend tests** pass (95% coverage).
- Alembic initial schema is applied; `alembic check` reports no drift.
- Frontend: `tsc --noEmit`, ESLint, **46 Vitest tests**, and production build pass with React 19, Vite 8, Tailwind CSS 4, and TypeScript 5.9.3; `npm audit --omit=dev` reports 0 vulnerabilities.
- Browser verification covered setup, login/logout, dashboard, products, stock movements, alerts, search, invitations, reports, settings, role restrictions, light/dark themes, URL state persistence, and coarse-pointer touch targets.
- Playwright E2E scripts pass against the real backend/PostgreSQL: `scripts/e2e_smoke.py` (login → product → report freshness → stock in → invalid stock-out blocked → stock out → cleanup/archive) and `scripts/e2e_ui_checks.py` (search focus, archived toggle, 320px overflow, ProductPicker keyboard).
- Production build and FastAPI production settings verified in Chromium through a local server matching the nginx SPA fallback, `/api/` proxy, security headers, and strict CSP; both Playwright scripts pass against it.
- Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1) is installed at `D:\Docker\DockerDesktop`; `docker compose config`, `docker compose up -d --build`, healthchecks, migrations, nginx headers/SPA/API proxy, volume persistence, Playwright E2E scripts, and backup/restore were verified against the real Compose stack.

## Frontend (Phase 4–5)

Stack: React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, shadcn-style Radix components, Lucide icons, Recharts, React Router 7, TanStack Query 5, React Hook Form + Zod, cmdk, sonner.

Routes: `/login`, `/setup`, `/invite/:token`, `/` (Dashboard), `/products`, `/products/new`, `/products/:id`, `/products/:id/edit`, `/categories`, `/stock-movements`, `/suppliers`, `/suppliers/:id`, `/alerts`, `/reports`, `/settings`, `/403`, and a not-found fallback. All authenticated routes are lazy-loaded and guarded.

- App shell: sidebar navigation with live alert badge, topbar, breadcrumbs, global search (`Ctrl/⌘+K`), notifications popover, theme switcher, user menu, responsive mobile sheet.
- Auth: access token stays in memory; refresh uses the HttpOnly cookie; 401 responses trigger a single-flight refresh and retry.
- Roles: Viewer sees read-only UI, no create/edit/import/restock controls, and only Profile + Appearance in Settings. Manager gets inventory actions but no team/organization administration. Backend remains the authority.
- Design: dark graphite surfaces with a restrained purple accent, plus a full light theme; Inter variable font bundled locally.
- Reports: Inventory Value, Stock Flow, and Movement History tabs with live charts/tables, search, category/product/date filters, day/week/month grouping, pagination, and CSV exports. Available to all authenticated roles.

## Backend API (Phase 2–5)

Base path: `/api/v1`. Swagger UI: `http://localhost:8000/docs`.

- `auth`: setup-status, setup, login, refresh, logout, me, change-password, accept-invitation
- `users`: list and update users (Admin)
- `invitations`: create, list, revoke invitation links (Admin)
- `organization`: read profile, update name/currency/timezone (Admin)
- `categories`: list with product counts and stock value, CRUD, delete blocked while products exist
- `suppliers`: list/detail with statistics, CRUD, delete blocked while referenced, stock-in history
- `products`: search/filter/sort/paginate, create with optional initial stock, update without quantity changes, archive/restore, CSV export, import template, validation/commit import
- `stock-movements`: immutable history with filters and pagination; create stock-in, stock-out, or adjustment with row-level locking; no update/delete endpoints
- `alerts`: low-stock and out-of-stock summary and filtered list
- `dashboard`: KPIs, movement overview, stock in vs out, inventory value by category, products by category, recent transactions, low stock, recently added
- `reports`: inventory valuation, stock-flow series, and movement history with filters/pagination, plus matching CSV exports
- `health`: `/health`, `/health/ready`

See [docs/SETUP.md](docs/SETUP.md) for commands.

Secrets are never committed. `.env` files are gitignored; `.env.example` files contain placeholders only.
