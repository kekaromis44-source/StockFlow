# StockFlow Implementation Plan

## Phase 1 — Architecture and foundation (completed)

Result: documented in [PHASE1_REPORT.md](PHASE1_REPORT.md). PostgreSQL 17.12 and Python 3.13.17 installed; databases, dependencies, and frontend build verified.

Deliverables:
- Architecture, database, decisions, and plan documents.
- Repository skeleton for backend and frontend.
- `.env.example` files, `.gitignore`, `.gitattributes`.
- Python 3.13 and PostgreSQL 17 installed and verified.
- Development and test databases created.
- Git repository initialized.
- Minimal frontend scaffold builds successfully.

Verification:
- `py -3.13 --version`
- `psql --version`
- database connection via SQLAlchemy/psql
- `npm.cmd run build`
- file structure and documentation review

## Phase 2 — Backend foundation (completed)

Result: documented in [PHASE2_REPORT.md](PHASE2_REPORT.md). 35 tests pass, coverage 95%, `ruff` and `mypy` clean, `alembic check` reports no drift, and uvicorn serves health/ready/OpenAPI.

Deliverables:
- FastAPI application factory, settings, logging, error handlers, request IDs.
- SQLAlchemy base/session and all models.
- Alembic initial migration with constraints, indexes, and immutability trigger.
- Auth: setup, login, refresh, logout, me, change password.
- Invitations and user management.
- RBAC dependencies and organization scoping.
- Tests: auth, setup, invitation, roles, tenancy.

Verification:
- `alembic upgrade head`, `alembic downgrade base`, `alembic upgrade head`
- `ruff check`, `mypy app`, `pytest`
- OpenAPI schema and Swagger auth check

## Phase 3 — Core inventory backend (completed)

Result: documented in [PHASE3_REPORT.md](PHASE3_REPORT.md). 50 tests pass (95% coverage), including concurrent stock-out without oversell; ruff, mypy, Alembic check, live OpenAPI, and frontend build are clean.

Deliverables:
- Categories, suppliers, products with filtering, sorting, pagination.
- Stock movement service with row locking and immutability.
- Low-stock/out-of-stock queries.
- Dashboard aggregates.
- Product CSV import/export endpoints.
- Tests: CRUD, SKU uniqueness, initial stock, stock in/out/adjustment, negative stock, concurrency, movement history, isolation, CSV.

Verification:
- Full backend test suite
- Concurrency test proving no oversell
- Direct SQL check that movement updates/deletes are blocked
- Dashboard/report totals checked against known fixtures

## Phase 4 — Frontend foundation and core pages (completed)

Result: documented in [PHASE4_REPORT.md](PHASE4_REPORT.md). All core pages are implemented against the real API; `tsc`, ESLint, and production build pass; manual browser verification covered admin, viewer, invite, stock movement, alerts, search, and theme flows.

Deliverables:
- Vite/React/TypeScript/Tailwind/shadcn design system.
- App shell: sidebar, topbar, breadcrumbs, global search, notifications, user menu, theme toggle.
- Auth/setup/invite pages and protected routes.
- Dashboard with KPI cards, charts, recent transactions, low stock, recent products, quick actions.
- Products list/detail/create/edit, categories, suppliers, stock movements, alerts, settings.
- Forms, tables, filters, pagination, dialogs, sheets, toasts, skeletons, empty/error states.
- Responsive layout and dark/light themes.

Verification:
- `tsc --noEmit`, ESLint, `npm run build` (Vitest + Playwright component/E2E tests are added in Phase 6)
- Manual browser checks for admin and viewer roles
- API integration verified against real backend

## Phase 5 — Analytics and reporting (completed)

Result: documented in [PHASE5_REPORT.md](PHASE5_REPORT.md). Six report endpoints (JSON + CSV for inventory, stock flow, and movement history), the Reports page with three tabs, and four new integration tests. 54 tests pass at 95% coverage; ruff, mypy, Alembic check, typecheck, ESLint, production build, and manual Admin/Viewer browser checks pass.

Deliverables:
- Backend reports endpoints: inventory value, stock in/out, inventory by category, most/lowest stocked, movement history, changes over time.
- Date/category/product filters and CSV exports for each report.
- Reports page with filters, charts, tables, and export actions.
- Report tests comparing totals against known fixtures and export output.
- CSV import/export regression tests and formula-injection neutralization checks.
- Optional: dedicated `/search` endpoint if the existing global search endpoints need consolidation.

Verification:
- Report totals compared with SQL fixtures
- Pagination, sorting, archived toggle, and category/product/date filters
- CSV headers/content checked; formula-injection neutralization verified
- Invalid and oversized date ranges rejected
- Viewer access and cross-organization isolation verified

## Phase 6 — Quality and polish

Status: complete. Result documented in [PHASE6_REPORT.md](PHASE6_REPORT.md) and [SECURITY_REVIEW.md](SECURITY_REVIEW.md). 64 backend integration tests pass at 95% coverage; 46 frontend Vitest tests pass across 10 files; ruff, mypy, Alembic check, typecheck, ESLint, production build, `npm audit --omit=dev`, and both Playwright E2E scripts pass. Security hardening added Origin checks on all cookie-setting auth endpoints, API `no-store`/CSP headers, production-only HSTS, sanitized 500 envelopes, and `httpx2` TestClient cleanup. Deferred backlog items (URL state, `aria-describedby`, touch targets, mobile table scroll regions, invite revoke confirmation, currency/timezone suggestions, UserMenu deep links, ThemeToggle radio semantics) are complete; remaining intentional deferrals are listed in the report.

Pre-phase skills-based quality pass: see [QUALITY_AUDIT.md](QUALITY_AUDIT.md).

Deliverables:
- Complete backend integration suite and frontend component tests.
- Playwright smoke test for login → product → stock in → stock out.
- Security review: tenancy, RBAC, tokens, cookies, headers, CSV, error leakage.
- Accessibility and responsive pass.
- Error boundaries, loading and empty states audited.
- Documentation updated with actual commands and screenshots optional.

Verification:
- `ruff`, `mypy`, `pytest --cov`
- `tsc`, ESLint, Vitest, production build
- Playwright smoke test
- Manual role matrix and cross-organization checks

## Phase 7 — Deployment preparation

Status: complete. Result documented in [PHASE7_REPORT.md](PHASE7_REPORT.md) and [DEPLOYMENT.md](DEPLOYMENT.md). Added backend/frontend Dockerfiles, non-root backend with migration-on-start entrypoint, nginx production config with SPA fallback, `/api/` proxy and strict security headers/CSP, Compose stack with PostgreSQL volume and healthchecks, updated root `.env.example`, and backup/restore documentation. The external theme bootstrap removes the only inline script so `script-src 'self'` works. Runtime-verified with Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1): `docker compose config` and `up -d --build` pass, all services become healthy, migrations run once and are idempotent, the volume survives `down`/`up -d`, nginx headers/SPA/API proxy work, both Playwright E2E scripts pass against `http://localhost:8080`, and backup/restore into a scratch database restores the expected rows.

Deliverables:
- Backend and frontend Dockerfiles.
- `docker-compose.yml` with PostgreSQL, backend, nginx.
- Production nginx config, security headers, SPA fallback, `/api` proxy.
- Migration-on-start strategy and healthchecks.
- Root `.env.example`, deployment documentation, backup/restore notes.
- Production build verified.

Verification:
- `docker compose config`
- `docker compose up -d --build` smoke test (passed with Docker Desktop 4.103.0 / Engine 29.10.2 / Compose v5.8.1)
- Migrations and healthchecks pass
- Production frontend build served correctly

## Post-phase — Portfolio README and hosted demo

Status: complete. Added `vercel.json` Services configuration (Vite frontend + FastAPI backend), managed PostgreSQL URL normalization and serverless `NullPool`, Neon Marketplace database, hosted demo at <https://stockflow-zeta-ashy.vercel.app>, seeded demo workspace, real app screenshots in `docs/screenshots/`, and a portfolio README with live demo credentials. Deployment notes are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Quality gate after every phase

1. Inspect file structure and imports.
2. Run backend lint/type/tests.
3. Run frontend typecheck/lint/tests/build.
4. Run migrations up/down where schema changed.
5. Smoke-test affected API endpoints.
6. Update documentation.
7. Report actual command output; do not claim unverified success.

## Current risks

- Docker Desktop 4.103.0 is installed at `D:\Docker\DockerDesktop` (WSL data root `D:\Docker\wsl`); Phase 7 Compose runtime verification passed. Keep image/volume growth in mind when rebuilding, and keep `.env` secrets out of git.
- The project lives on `D:\StockFlow` (D: ~730 GB free, C: ~71 GB free after cleanup); keep caches lean.
- Historical inventory value is intentionally not reconstructed; only current value is reported.
- Report range caps (731 days total, 366 daily points) are enforced by the API; use weekly or monthly grouping for longer periods.
- PostgreSQL superuser password is stored outside the repository in the temp directory; move it to a password manager.
