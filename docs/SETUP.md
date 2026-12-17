# Local Development Setup (Windows)

## Verified versions

| Component | Version |
|---|---|
| Python | 3.13.17 (`py -3.13`) |
| PostgreSQL | 17.12, service `postgresql-x64-17`, port 5432 |
| Node.js | 24.22.1 |
| npm | 11.19.1 (use `npm.cmd`; `npm.ps1` is blocked by Execution Policy) |

PostgreSQL binaries are installed at `C:\Program Files\PostgreSQL\17\bin`. If `psql` is not on `PATH`, call it with the full path.

## 1. Local database

The local PostgreSQL service is set to start automatically. Databases and role:

- role `stockflow` (login, no superuser/createdb/createrole)
- database `stockflow` owned by `stockflow`
- database `stockflow_test` owned by `stockflow`
- extension `pg_trgm` is available for search indexes

To recreate the role/databases on a fresh machine, run as the `postgres` superuser:

```powershell
$env:PGPASSWORD = "<postgres-superuser-password>"
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"

& $psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE ROLE stockflow LOGIN PASSWORD '<app-password>' NOSUPERUSER NOCREATEDB NOCREATEROLE;"
& $psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE stockflow OWNER stockflow;"
& $psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE stockflow_test OWNER stockflow;"
```

Secrets are never committed:

- `backend/.env` contains the local app database password and JWT secret. It is gitignored.
- The generated local `postgres` superuser password is stored outside the repository at `C:\Users\User\AppData\Local\Temp\opencode\stockflow_pg_super.txt`. Move it to a password manager before temp cleanup.

## 2. Backend

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env   # only if backend/.env does not exist
```

Run quality checks:

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m mypy app
.\.venv\Scripts\python.exe -m pytest
```

The suite covers auth/roles, invitations, categories, suppliers, products, stock movements and concurrency, CSV import/export, dashboard, alerts, reports, and security (headers, HSTS, CORS, Origin/CSRF checks, JWT validation, error sanitization, cookie flags). It runs against `stockflow_test`; the test session applies Alembic migrations and truncates tables before each test. Current suite: 65 tests at 95% coverage.

Run the API dev server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Open Swagger UI at `http://localhost:8000/docs`. Health probes: `/health` and `/health/ready`.

Run migrations:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
```

Tests run against `stockflow_test` (configured through `TEST_DATABASE_URL` in `.env`). The test session applies Alembic migrations and truncates tables before each test. Current suite: 65 tests, including a concurrent stock-out test, report totals/export checks, timezone bucketing, cross-organization isolation, and security header/origin/error-sanitization coverage. TestClient uses `httpx2` (dev dependency) to avoid the Starlette deprecation warning.

## 3. Frontend

```powershell
cd frontend
npm.cmd install
Copy-Item .env.example .env   # only if frontend/.env does not exist
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test                  # Vitest + Testing Library (46 tests, 10 files)
npm.cmd run test:watch
npm.cmd run build
npm.cmd run dev               # http://localhost:5173
```

Vite proxies `/api` to `http://127.0.0.1:8000` in development. `VITE_API_URL=/api/v1` is used by the frontend. The UI uses React 19, Tailwind CSS 4, shadcn-style Radix components, React Router 7, TanStack Query 5, React Hook Form + Zod, and Recharts. TypeScript is pinned to 5.9.3 because `typescript-eslint` 8.x does not yet support TypeScript 7.

If port 5173 is already in use, start Vite on another port and add that exact origin to `CORS_ORIGINS` in `backend/.env` (for example `http://localhost:5180`). All cookie-setting auth endpoints (setup, login, accept-invitation, refresh, logout) enforce the Origin allow-list, so an unlisted origin cannot establish or restore a session.

### Production/deployment build

The production deployment (Docker Compose with PostgreSQL, FastAPI, and nginx) is described in [DEPLOYMENT.md](DEPLOYMENT.md). Use the backend venv to inspect/validate Compose YAML on this machine since Docker is unavailable, and rebuild the frontend with `npm.cmd run build`; note that the theme bootstrap moved to `frontend/public/theme-init.js` so the production CSP can use strict `script-src 'self'`.

### E2E smoke test

`scripts/e2e_smoke.py` drives Chromium with Playwright through the real UI: sign in as Admin, create a product, receive stock, write off stock, verify stock and history, then (by default) write off the remainder and archive the product. It expects the backend and frontend to be running and a Python interpreter with Playwright + Chromium installed (the system Python on this machine qualifies; the backend venv does not include Playwright).

```powershell
# with backend on :8000 and frontend on :5173
python scripts\e2e_smoke.py

# other port/origin (also add the origin to backend CORS_ORIGINS)
python scripts\e2e_smoke.py --base-url http://127.0.0.1:5180
```

Defaults: Admin `admin@stockflow.demo` / `AdminPass123!` (override with `--email`/`--password` or `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`). Pass `--no-cleanup` to keep the product active, or `--headed` to watch the browser. Screenshots are written to `test-results/` (gitignored).

`scripts/e2e_ui_checks.py` runs read-only UI regression checks: report search keeps focus during query reloads, `Include archived` toggles correctly, all report tabs fit a 320px viewport without horizontal overflow, and ProductPicker supports combobox/listbox roles with ArrowDown/Enter selection.

```powershell
python scripts\e2e_ui_checks.py --base-url http://127.0.0.1:5180
```

## 4. Environment files

| File | Purpose | Committed |
|---|---|---|
| `.env.example` | Docker Compose / deployment template | yes |
| `backend/.env.example` | local backend template | yes |
| `frontend/.env.example` | local frontend template | yes |
| `backend/.env` | local secrets and DB URLs | no |
| `frontend/.env` | local frontend API URL | no |

## 5. Known local notes

- Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1) is installed at `D:\Docker\DockerDesktop` with WSL data root `D:\Docker\wsl`; the Phase 7 Compose stack was runtime-verified (`docker compose config`, `up -d --build`, healthchecks, migrations, nginx proxy/headers, volume persistence, Playwright E2E, backup/restore). A local gitignored root `.env` is required to start the stack; see [DEPLOYMENT.md](DEPLOYMENT.md). On this machine WSL2 root-bus devices had been disabled by a system optimizer (root cause: `CSConfigFlags=1` in the Hardware Profiles Enum keys); they are fixed, but avoid "optimizer" tools that disable root bus devices.
- `npm.cmd` is used because PowerShell blocks `npm.ps1`.
- Drive C has ~71 GB free and drive D ~730 GB free after cleanup; the PostgreSQL installer was removed after installation. pgAdmin and Stack Builder were intentionally not installed.
- PostgreSQL `pg_trgm` is available for optional search indexes.
