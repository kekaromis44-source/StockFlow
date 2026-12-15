# StockFlow — Inventory Management System

StockFlow is a commercial-style inventory management system for small shops, online stores, and local businesses. It combines a React SPA with a FastAPI REST backend and PostgreSQL.

**Status:** Phase 2 complete — backend foundation, auth, RBAC, invitations, organization isolation, and initial schema are implemented and tested. Inventory modules begin in Phase 3.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Lucide, Recharts, React Router, TanStack Query, React Hook Form, Zod |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2.0 (sync), Pydantic 2, Alembic |
| Database | PostgreSQL 17 |
| Auth | Argon2id, short-lived JWT access token in memory, opaque HttpOnly refresh cookie |
| Testing | pytest + real PostgreSQL, Vitest + Testing Library, Playwright smoke |

## Roles

- **Admin** — full access, organization settings, users, invitations.
- **Manager** — products, categories, suppliers, stock movements, imports, reports.
- **Viewer** — read-only access to data and reports, including CSV export.

The backend enforces every permission and scopes every query to the current user's organization. Hiding UI actions is not treated as authorization.

## Repository layout

```
backend/          FastAPI application, models, services, Alembic, tests
frontend/         React SPA
docs/             Architecture, database, decisions, plan
.env.example      Deployment/Compose variables
```

## Documentation

- [Local setup](docs/SETUP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE.md)
- [Implementation plan](docs/PLAN.md)
- [Architecture decisions](docs/DECISIONS.md)
- [Phase 1 report](docs/PHASE1_REPORT.md)
- [Phase 2 report](docs/PHASE2_REPORT.md)

## Verified local environment

- Python 3.13.17, PostgreSQL 17.12, Node.js 24.22.1, npm 11.19.1
- Local databases `stockflow` and `stockflow_test` are created and reachable through SQLAlchemy.
- Backend dependencies are installed in `backend/.venv`; `ruff`, `mypy`, and 35 backend tests pass (95% coverage).
- Alembic initial schema is applied; `alembic check` reports no drift.
- Frontend production build passes with Vite 8 and React 19.

## Backend API (Phase 2)

Base path: `/api/v1`. Swagger UI: `http://localhost:8000/docs`.

- `auth`: setup-status, setup, login, refresh, logout, me, change-password, accept-invitation
- `users`: list and update users (Admin)
- `invitations`: create, list, revoke invitation links (Admin)
- `organization`: read profile, update name/currency/timezone (Admin)
- `health`: `/health`, `/health/ready`

See [docs/SETUP.md](docs/SETUP.md) for commands.

Secrets are never committed. `.env` files are gitignored; `.env.example` files contain placeholders only.
