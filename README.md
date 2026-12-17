# StockFlow

**Inventory management that keeps stock, audits, and teams in sync.**

StockFlow is a full-stack inventory management SaaS for small shops, online stores, and local businesses. It pairs a fast React workspace with a FastAPI API and PostgreSQL, and treats stock as an auditable ledger rather than an editable number.

[**Live demo →**](https://stockflow-zeta-ashy.vercel.app)

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.13-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Vercel](https://img.shields.io/badge/Vercel-deployed-000000?logo=vercel&logoColor=white)](https://vercel.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

![StockFlow dashboard](docs/screenshots/dashboard-dark.png)

## Live demo

The demo runs on **Vercel** with a **Neon PostgreSQL** database and is seeded with a realistic catalog, suppliers, and 30 days of stock history.

**Demo URL:** <https://stockflow-zeta-ashy.vercel.app>  
**Sign-in page:** <https://stockflow-zeta-ashy.vercel.app/login>

### How to sign in

1. Open the **Sign-in page** link above. It opens the StockFlow login form with **Email** and **Password** fields.
2. Enter one of the demo accounts from the table below — copy the email and password exactly (they are case-sensitive and include the `!`).
3. Click **Sign in**. You will land on the **Demo Retail** dashboard.
4. To try the other role, open the avatar menu in the top-right corner, click **Sign out**, and sign in with the other account (or use a private/incognito window).

No registration or first-run setup is needed: the demo organization and both accounts already exist. Public sign-up and self-service account creation are disabled by design — StockFlow is invite-only after the initial workspace setup.

| Role | Email | Password | What you can do |
|---|---|---|---|
| **Viewer** | `viewer@stockflow.demo` | `ViewerPass123!` | Browse the dashboard, products, suppliers, alerts, movements, reports; export CSV. Read-only. |
| **Manager** | `manager@stockflow.demo` | `ManagerPass123!` | Everything Viewer can do, plus create/edit products and categories, manage suppliers, record stock in/out/adjustments, and import products from CSV. |

Start with **Viewer** if you just want to look around without changing anything. Use **Manager** to try the inventory write flows. Admin access is intentionally not published for the public demo.

> The demo database is shared. Please don't change account passwords or remove seeded records so the next visitor sees the same workspace.

## What it does

- **Dashboard** — live KPIs for stock value, low-stock items, out-of-stock items, movement activity, category mix, and inventory value.
- **Product catalog** — search, filter, sort, paginate, CSV import/export, barcodes, suppliers, categories, soft archive/restore.
- **Stock ledger** — stock in, stock out, and quantity adjustments recorded as immutable movements with before/after quantities.
- **Alerts** — low-stock and out-of-stock queues with one-click restock.
- **Reports** — inventory valuation, stock-flow series, and complete movement history with filters, grouping, pagination, and CSV export.
- **Team access** — invite-only onboarding after first-run setup, Admin / Manager / Viewer roles, per-organization isolation.
- **Workspace settings** — organization profile, currency, timezone, user management, invitations, light/dark themes.
- **Responsive UI** — keyboard-friendly command search, accessible dialogs and tables, mobile navigation.

## Screenshots

| Product catalog | Product detail & ledger |
|---|---|
| ![Products](docs/screenshots/products-dark.png) | ![Product detail](docs/screenshots/product-detail-dark.png) |

| Immutable stock movements | Low-stock alerts |
|---|---|
| ![Stock movements](docs/screenshots/stock-movements-dark.png) | ![Alerts](docs/screenshots/alerts-dark.png) |

| Stock-flow reporting | Light theme |
|---|---|
| ![Stock flow report](docs/screenshots/reports-stock-flow-dark.png) | ![Light theme dashboard](docs/screenshots/dashboard-light.png) |

| Inventory valuation | Sign in |
|---|---|
| ![Inventory report](docs/screenshots/reports-inventory-dark.png) | ![Login](docs/screenshots/login-dark.png) |

<p align="center">
  <img src="docs/screenshots/dashboard-mobile-dark.png" alt="StockFlow on a mobile viewport" width="300">
  <br>
  <sub>Responsive layout down to 320 px</sub>
</p>

## Architecture

```text
┌─────────────────────────────┐
│  React 19 SPA (Vite)        │
│  TanStack Query · Recharts  │
│  Tailwind CSS 4 · Radix UI  │
└──────────────┬──────────────┘
               │ same-origin /api/v1
               │ access JWT + HttpOnly refresh cookie
┌──────────────▼──────────────┐
│  FastAPI                    │
│  thin routers → services    │
│  SQLAlchemy 2.0 · Alembic   │
└──────────────┬──────────────┘
               │
┌──────────────▼──────────────┐
│  PostgreSQL 17              │
│  org-scoped data · triggers │
└─────────────────────────────┘
```

The frontend never talks to the database directly. FastAPI owns authorization, validation, pagination, aggregates, CSV generation, and every stock mutation. On Vercel, the SPA and API are served from the same origin through a `/api/*` rewrite, so cookies and CORS behave like the Docker/nginx deployment.

## Stock integrity by design

Stock quantity is not a free-form product field:

- Every quantity change creates a **new immutable `stock_movements` row** with `previous_quantity` and `new_quantity`.
- Mutations run in **atomic transactions with `SELECT ... FOR UPDATE` row locks**.
- **Negative stock is rejected** in the service layer and by database check constraints.
- A **database trigger blocks UPDATE and DELETE** on stock movements, so the audit trail cannot be rewritten.
- Adjustments accept the **new actual quantity**; the server computes and records the delta.
- Products are **soft-archived**, never hard-deleted while they still hold stock.
- Reports and dashboard aggregates are computed by the backend from the ledger, not by the browser.

## Security model

- Every query and mutation is scoped server-side to the authenticated user's organization.
- Admin, Manager, and Viewer permissions are enforced by the API; hiding UI controls is not authorization.
- Passwords use **Argon2id**. Access tokens are short-lived JWTs held in memory; refresh tokens are opaque, HttpOnly, `SameSite` cookies.
- Cookie-setting auth endpoints enforce an **Origin allow-list**.
- Production responses carry a strict CSP, HSTS, `nosniff`, `DENY` framing, referrer and permissions policies; API responses are `no-store`.
- Setup is first-run only; afterwards accounts join through Admin-issued invitation links.
- API docs are disabled in production; secrets stay in environment variables and are never committed.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, shadcn-style Radix components, TanStack Query 5, React Router 7, React Hook Form + Zod, Recharts, Lucide |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2.0 (sync), Pydantic 2, Alembic, Argon2id, PyJWT |
| Database | PostgreSQL 17 |
| Testing | pytest integration tests against real PostgreSQL, Vitest + Testing Library, Playwright E2E |
| Deployment | Docker Compose (nginx + FastAPI + PostgreSQL), Vercel Services + Neon PostgreSQL |

## Quick start

### Docker Compose

```powershell
Copy-Item .env.example .env
# Set POSTGRES_PASSWORD, SECRET_KEY, CORS_ORIGINS, and FRONTEND_URL in .env
docker compose config
docker compose up -d --build
```

Open **http://localhost:8080**. On an empty database, the app redirects to `/setup` to create the first organization and Admin. The backend runs Alembic migrations on start, waits for PostgreSQL, and is never published outside the Compose network.

### Local development

```powershell
# Backend
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd frontend
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

Open **http://localhost:5173**. Vite proxies `/api` to FastAPI on port 8000.

## Quality checks

```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m mypy app
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term
.\.venv\Scripts\python.exe -m alembic check

# Frontend
cd frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Current verified suite:

- **65 backend integration tests**, 95% coverage, against real PostgreSQL.
- **46 frontend Vitest/Testing Library tests** across 10 files.
- **Playwright E2E** covering login, product creation, report freshness, stock in/out, invalid stock-out blocking, cleanup/archive, report focus, archived filtering, 320 px overflow, and keyboard combobox behavior.
- Docker Compose and the live Vercel deployment were exercised with the same real-app scripts.

## Project structure

```text
backend/
  app/api/v1/        FastAPI routers
  app/services/      business logic and transactions
  app/repositories/  SQLAlchemy queries and aggregates
  app/models/        SQLAlchemy models and enums
  app/schemas/       Pydantic request/response models
  app/core/          config, security, cookies, errors, pagination
  tests/             pytest integration tests
frontend/
  src/app/           router and providers
  src/features/      dashboard, products, movements, reports, alerts, settings, auth
  src/components/    app shell and shared UI primitives
  src/services/      typed API clients
  src/hooks/         auth, URL state, search, theme
docs/                architecture, database, decisions, deployment, phase reports
scripts/             Playwright E2E verification
docker-compose.yml   PostgreSQL + backend + nginx stack
vercel.json          Vercel Services configuration for the hosted demo
```

## Documentation

- [Local setup](docs/SETUP.md)
- [Deployment guide](docs/DEPLOYMENT.md) — Docker Compose and Vercel/Neon
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE.md)
- [Architecture decisions](docs/DECISIONS.md)
- [Implementation plan](docs/PLAN.md)
- [Security review](docs/SECURITY_REVIEW.md)
- [Quality audit](docs/QUALITY_AUDIT.md)
- [Phase 7 report](docs/PHASE7_REPORT.md)

## Demo data

The hosted demo workspace (`Demo Retail`) includes 4 categories, 3 suppliers, 16 products, and a 30-day movement ledger with stock-ins, sales, low-stock items, and an out-of-stock item. It is seeded through the public API and direct SQL movement inserts so the dashboard and reports reflect a realistic operating history.

## License

MIT © 2026 kekaromis44-source. See [LICENSE](LICENSE).

---

Built as a portfolio project with an emphasis on correctness, auditability, and a calm, usable interface. If you're reviewing the code, start with [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).
