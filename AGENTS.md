# StockFlow — Agent Guide

This file gives coding agents the project map, commands, invariants, and skill routing for this repository. Read it before making changes.

## Project

StockFlow is an inventory management SaaS: React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + shadcn-style Radix + TanStack Query + Recharts frontend, FastAPI + SQLAlchemy 2.0 (sync) + Pydantic 2 + Alembic backend, PostgreSQL 17.

- Phases 1–7 are complete (see `docs/PHASE*_REPORT.md`), plus a skills-based quality pass (`docs/QUALITY_AUDIT.md`) and security review (`docs/SECURITY_REVIEW.md`). Current test suite: 65 backend integration tests (95% coverage) and 46 frontend Vitest/Testing Library tests across 10 files. Phase 7 added Docker Compose deployment packaging and it is runtime-verified on this machine with Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1), including image builds, migrations-on-start, healthchecks, nginx proxy/headers, Playwright E2E on `http://localhost:8080`, and backup/restore.
- Product docs live in `docs/` (`ARCHITECTURE.md`, `DATABASE.md`, `DECISIONS.md`, `PLAN.md`, `SETUP.md`, `DEPLOYMENT.md`).
- Local demo workspace: `Demo Retail`, admin `admin@stockflow.demo` / `AdminPass123!`, viewer `viewer2@stockflow.demo` / `ViewerPass123!`.
- Test database `stockflow_test` is isolated and truncated before every pytest test. Never run tests against the dev database.

## Commands

Run from `D:\StockFlow\backend`:

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m mypy app
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term
.\.venv\Scripts\python.exe -m alembic check
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Run from `D:\StockFlow\frontend` (use `npm.cmd`; PowerShell may block `npm.ps1`):

```powershell
& "C:\Program Files\nodejs\npm.cmd" run typecheck
& "C:\Program Files\nodejs\npm.cmd" run lint
& "C:\Program Files\nodejs\npm.cmd" test
& "C:\Program Files\nodejs\npm.cmd" run build
& "C:\Program Files\nodejs\npm.cmd" run dev
```

- Vite proxies `/api` to `http://127.0.0.1:8000` in development. If port 5173 is busy, start Vite on another port **and** add that exact origin to `CORS_ORIGINS` in `backend/.env`; setup/login/accept-invitation/refresh/logout enforce the Origin allow-list.
- `.env` files hold local secrets, are gitignored, and must never be committed.
- System Python has Playwright + Chromium installed for E2E scripts; the backend venv may not. Scripts: `scripts/e2e_smoke.py` (full CRUD/stock-in/out smoke with cleanup) and `scripts/e2e_ui_checks.py` (report focus, archived toggle, 320px overflow, ProductPicker keyboard).
- Production/deployment commands (from repo root; Docker Desktop 4.103.0 is installed locally at `D:\Docker\DockerDesktop`): `docker compose config`, `docker compose up -d --build`, `docker compose ps`, `docker compose logs -f backend`. Root `.env` is created from `.env.example` and gitignored; see `docs/DEPLOYMENT.md` for secrets, TLS, migrations, backups, and restores.
- Hosted demo: Vercel project `eliot-production/stockflow` at `https://stockflow-zeta-ashy.vercel.app` (Vercel Services + Neon PostgreSQL). Deploy with `npx.cmd --yes vercel@latest deploy --prod --yes`; migrations are run locally against Neon’s unpooled URL before deploy. Demo accounts: viewer `viewer@stockflow.demo` / `ViewerPass123!`, manager `manager@stockflow.demo` / `ManagerPass123!`; admin is not published for the public demo. See `docs/DEPLOYMENT.md`.
- Production build serving: nginx (`frontend/nginx.conf`) serves `frontend/dist` with SPA fallback, `/api/` proxy to `backend:8000`, strict CSP (`script-src 'self'`; theme bootstrap is `frontend/public/theme-init.js`, not inline), and security headers. Keep it that way when editing `index.html`.

## Code map

Backend (`backend/app/`):

- `api/v1/` — thin FastAPI routers; auth dependency + org context in `api/deps.py`.
- `services/` — business logic and transactions (auth, products, stock, reports, CSV).
- `repositories/` — SQLAlchemy queries and aggregates (`stock_queries.py`, `report_queries.py`, `dashboard_queries.py`, ...).
- `models/` — SQLAlchemy models and enums; `schemas/` — Pydantic request/response models.
- `core/` — config, security, cookies, errors, pagination, dates, validators.
- `tests/` — pytest integration tests using real PostgreSQL fixtures in `tests/conftest.py` and helpers in `tests/helpers.py`; `test_security.py` covers headers, CORS, Origin checks, JWT validation, and error sanitization.

Frontend (`frontend/src/`):

- `app/` — router, providers, protected routes; `components/layout/` — app shell.
- `features/<domain>/` — pages, dialogs, forms (dashboard, products, categories, suppliers, stock-movements, alerts, reports, settings, auth).
- `components/ui/` — shadcn-style primitives; `components/common/` — shared DataTable, Pagination, dialogs, states, Money, StatusBadge.
- `services/` — typed API clients; `lib/api-client.ts` handles access token, single-flight refresh, downloads.
- `hooks/` (including URL state `use-url-params.ts` and `use-search-query.ts`), `lib/`, `types/api.ts`, `styles.css` (design tokens, dark/light themes).
- Frontend tests live beside their source files as `*.test.ts(x)`, with setup/render helpers in `src/test/` and config in `vitest.config.ts`.

Deployment files (repo root / images):

- `vercel.json` — Vercel Services config: `frontend/` (Vite SPA + fallback + security headers/CSP) and `backend/` (`app.main:app`), with `/api/(.*)` routed to the backend service. `.vercelignore` excludes local secrets/tests/docs from uploads.
- `docker-compose.yml` — `db` (PostgreSQL 17, named volume, no published port), `backend` (migration-on-start, internal `expose`, readiness healthcheck), `web` (nginx, loopback bind by default, `/healthz`, depends on backend healthy).
- `docs/screenshots/` — committed real app captures used by `README.md`.
- `backend/Dockerfile`, `backend/docker-entrypoint.sh` — non-root runtime image; entrypoint runs `alembic upgrade head` then execs Uvicorn.
- `frontend/Dockerfile`, `frontend/nginx.conf` — multi-stage Node build into nginx; SPA fallback, `/api/` proxy, security headers/CSP.
- `.env.example` — root Compose template; never commit `.env`.

## Non-negotiable invariants

- **Organization isolation**: every query and mutation is scoped server-side to the authenticated user's organization.
- **RBAC**: Admin (full), Manager (inventory CRUD), Viewer (read-only + CSV export). Backend is the authority; hiding UI is not authorization.
- **Stock integrity**: quantity changes only through immutable `stock_movements`; no negative stock; atomic transactions with row locks (`SELECT ... FOR UPDATE`); adjustments accept the new actual quantity and compute delta server-side. Movement immutability is also enforced by a DB trigger.
- **Products** are soft-archived, never hard-deleted while quantity > 0.
- **CSV**: UTF-8 BOM, formula-injection neutralization via helpers in `services/csv_service.py`; imports create new products only and roll back atomically.
- **Dates/reports**: store UTC; day/week/month buckets and day bounds use the organization/user timezone. Report range caps are enforced by the API.
- **Real data only**: no mock data in app code; backend owns calculations.
- **Phase workflow**: finish a phase → run all checks → update `docs/PHASE<N>_REPORT.md`, `README.md`, `docs/PLAN.md` (and `SETUP.md` if commands change) → commit. Wait for user confirmation before starting the next phase unless told otherwise.
- **Verification before claims**: run the actual commands and report real output; never claim unverified success.

## Skill routing

Skills live in the agent runtime (`~/.claude/skills`) and are loaded with the `skill` tool. Load and follow relevant skills **before** acting; announce which skill you are using and why. User instructions take precedence over skills; process skills come before implementation skills.

| Situation | Skills to load |
|---|---|
| Start of any task; deciding which skills apply | `using-superpowers` |
| New feature / behavior change / design work | `brainstorming` (present design, get approval before implementing) → `writing-plans` if multi-step → `executing-plans` or `subagent-driven-development` |
| Any feature or bugfix implementation | `test-driven-development` |
| Bug, failing test, unexpected behavior | `systematic-debugging` first, then `test-driven-development` |
| Before merging / after a feature | `requesting-code-review`; then `receiving-code-review` for feedback |
| Independent parallel investigations or tasks | `dispatching-parallel-agents` |
| Isolated branch/worktree work | `using-git-worktrees`; wrap-up with `finishing-a-development-branch` |
| Frontend design/UI review | `frontend-design`, `ui-ux-pro-max`, `emil-design-eng`, `apple-design`, `web-design-guidelines` |
| Motion/animation audit | `find-animation-opportunities`; `vercel-react-view-transitions` only if view transitions are added |
| Browser/E2E verification | `webapp-testing` (Python Playwright scripts + `with_server.py`); `browser` for in-app browser checks |
| Exploratory UI prototype | `prototype` |
| Before claiming done / committing | `verification-before-completion` |
| Chat summary with cards/tables | `ui-render` (optional presentation only) |

Not applicable to StockFlow (do not force): `officecli-*` (docx/pptx/xlsx deliverables), academic/scientific/statistics/citation/peer-review skills, `sleek-design-mobile-apps`, `popo-public`, `free-model-setup`, `create-automation`, `web-artifacts-builder`, `morph-ppt*`. Use `context-search` only when explicitly asked about past sessions.

## Definition of done

1. Tests covering the behavior (backend integration tests; frontend E2E/component tests where applicable).
2. `ruff`, `mypy app`, `pytest`, `alembic check` clean.
3. `typecheck`, `lint`, `build` clean; `npm audit --omit=dev` clean when dependencies change.
4. Real-app verification for user-facing changes.
5. Docs updated; changes committed with a clear message; working tree clean.
