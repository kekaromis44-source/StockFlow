# Deployment Guide

StockFlow deploys as three Docker Compose services:

| Service | Image / build | Purpose | Published to host |
|---|---|---|---|
| `db` | `postgres:17-alpine` | PostgreSQL 17 with named volume `postgres_data` | No |
| `backend` | `backend/Dockerfile` (`python:3.13-slim`, non-root) | FastAPI API, runs Alembic migrations on start | No (internal `expose` only) |
| `web` | `frontend/Dockerfile` (`node:24-alpine` build → `nginx:1.28-alpine`) | Serves the production SPA, proxies `/api/` to `backend` | Yes, loopback `127.0.0.1:8080` by default |

The browser talks only to nginx on one origin. Nginx serves the SPA with a fallback to `/index.html` for client-side routes, forwards `/api/` to FastAPI, and adds security headers (including a strict CSP with `script-src 'self'`). The backend container is not reachable from outside the Compose network, and PostgreSQL is not published at all.

## Prerequisites

- Docker Engine 24+ with Compose v2 (`docker compose`).
- A host with enough disk for the PostgreSQL volume and backups.
- For any non-local access: TLS termination in front of the `web` service (reverse proxy, load balancer, or ingress) and a DNS name.

> Runtime verified on this machine with Docker Desktop 4.103.0 (Engine 29.10.2, Compose v5.8.1): `docker compose config`, `docker compose up -d --build`, healthchecks, migration-on-start, nginx headers/SPA/API proxy, volume persistence across `docker compose down`/`up -d`, both Playwright E2E scripts against `http://localhost:8080`, and a `pg_dump`/`pg_restore` backup round-trip into a scratch database all passed. See [PHASE7_REPORT.md](PHASE7_REPORT.md) for details.

## Hosted demo: Vercel Services + Neon

The portfolio demo is deployed as one Vercel project using **Services** (beta) and a Neon PostgreSQL database provisioned through the Vercel Marketplace:

- **Production URL:** <https://stockflow-zeta-ashy.vercel.app>
- **Project:** `eliot-production/stockflow`
- **Database:** Neon free plan, pooled `DATABASE_URL` injected by the integration.

### How routing works

[`vercel.json`](../vercel.json) declares two services and keeps the public surface same-origin:

| Service | Root | Runtime | Responsibility |
|---|---|---|---|
| `frontend` | `frontend/` | Vite static build | SPA, `/theme-init.js`, SPA fallback, security headers/CSP |
| `backend` | `backend/` | FastAPI (`app.main:app`) | `/api/v1/*`, health probes |

Top-level rewrites send `/api/(.*)` to the backend service and every other path to the frontend service. The backend receives the original `/api/v1/...` path, so the existing FastAPI routers work unchanged. Because the browser sees one origin, the refresh cookie, Origin checks, and CORS behave like the nginx deployment.

The backend normalizes managed PostgreSQL URLs (`postgresql://` and `postgres://` become `postgresql+psycopg://`) and uses SQLAlchemy `NullPool` when the `VERCEL` environment variable is present. This avoids holding serverless database connections open between invocations.

### Environment variables

Set these on the Vercel project for **Production** (and Preview if you use preview deployments):

| Variable | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `COOKIE_SECURE` | `true` |
| `DOCS_ENABLED` | `false` |
| `SECRET_KEY` | Random secret, at least 32 characters |
| `CORS_ORIGINS` | Exact production origin, e.g. `https://stockflow-zeta-ashy.vercel.app` |
| `FRONTEND_URL` | Same exact origin, used in invitation links |
| `DATABASE_URL` | Injected automatically by the Neon integration |

Generate the JWT secret locally and add it without printing it into logs:

```powershell
$bytes = New-Object byte[] 36
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$secret = [Convert]::ToBase64String($bytes).Replace('+','-').Replace('/','_').TrimEnd('=')
npx vercel@latest env add SECRET_KEY production --value $secret --sensitive --yes --force
```

### Migrations

Vercel Functions are request-scoped, so migrations are **not** run on deploy. Apply them from a trusted machine against the unpooled Neon connection:

```powershell
# Pull production env vars, then run Alembic with DATABASE_URL_UNPOOLED
npx vercel@latest env pull .env.vercel.production --environment=production --yes
cd backend
$line = Get-Content ..\.env.vercel.production | Where-Object { $_ -match '^DATABASE_URL_UNPOOLED=' } | Select-Object -First 1
$env:DATABASE_URL = ($line -replace '^DATABASE_URL_UNPOOLED=', '').Trim('"').Trim("'")
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
```

Do not commit the pulled env file. Add `.env.vercel.production` to your local ignore list if you choose a different filename; the repository already ignores `.env.*`.

### Deploy and verify

```powershell
npx vercel@latest link --yes --scope eliot-production --project stockflow
npx vercel@latest deploy --prod --yes
```

Post-deploy checks:

```powershell
curl.exe -s https://stockflow-zeta-ashy.vercel.app/api/v1/auth/setup-status
curl.exe -s -o NUL -w "%{http_code}" https://stockflow-zeta-ashy.vercel.app/products
python scripts\e2e_ui_checks.py --base-url https://stockflow-zeta-ashy.vercel.app
```

Verified on the hosted demo: root and deep links return the SPA, `/healthz` returns `ok`, `setup-status` responds with `no-store`, security headers/CSP match the nginx configuration, both demo roles can sign in, the dashboard loads real Neon data, and the Playwright UI checks pass.

### Serverless notes

- The Vercel project uses the **Services** beta. Keep build settings inside each service and public routing/rewrites at the top level of `vercel.json`.
- Function execution is capped at 30 seconds in `vercel.json`; report queries and stock mutations are designed to stay well below that.
- Neon's pooled connection string is the right choice for the app; use the unpooled URL only for migrations and administrative tasks.
- Vercel does not run `docker-entrypoint.sh`, so `RUN_MIGRATIONS` is a Compose-only setting.
- The hosted demo uses seeded portfolio data. To reset it, truncate `stock_movements`, reset product quantities, and re-seed through the API; do not point the demo at production business data.

## Quick start

From the repository root:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and replace every placeholder:

- `POSTGRES_PASSWORD` — use a URL-safe secret because it is embedded in `DATABASE_URL`:
  ```powershell
  python -c "import secrets; print(secrets.token_urlsafe(48))"
  ```
- `SECRET_KEY` — at least 32 characters; values containing `change-me` are rejected at startup.
- `CORS_ORIGINS` and `FRONTEND_URL` — the public origin users open, without a trailing slash (for example `https://inventory.example.com`). `CORS_ORIGINS` may list multiple origins comma-separated.

Validate and start:

```powershell
docker compose config
docker compose up -d --build
docker compose ps
```

Open `http://localhost:8080`. On an empty database the app redirects to `/setup` to create the first organization and Admin; afterwards users join only through Admin-issued invitation links.

Local evaluation on `http://localhost:8080` works with the production defaults (`ENVIRONMENT=production`, `COOKIE_SECURE=true`) in current Chromium because `localhost` is treated as a secure context. For LAN/IP access or any real deployment, serve over HTTPS; do not use plain HTTP with `COOKIE_SECURE=true`, since browsers will not send the Secure refresh cookie over an insecure origin.

### Local plain-HTTP LAN test (temporary only)

If you must evaluate over `http://<lan-ip>:8080` without TLS, set all of the following in `.env`, understanding this is insecure and not for production:

```dotenv
FRONTEND_BIND=0.0.0.0
ENVIRONMENT=development
COOKIE_SECURE=false
```

Prefer putting a TLS reverse proxy in front of the loopback-bound `web` service instead.

## Configuration reference

All variables are read from the root `.env` by Docker Compose; the template is [`.env.example`](../.env.example).

| Variable | Default | Notes |
|---|---|---|
| `POSTGRES_DB` | `stockflow` | Database name. |
| `POSTGRES_USER` | `stockflow` | Database role; created as superuser in the container. |
| `POSTGRES_PASSWORD` | required | Must be URL-safe (or percent-encoded for `DATABASE_URL`). |
| `APP_NAME` | `StockFlow` | Backend application name. |
| `ENVIRONMENT` | `production` | `production` enforces `COOKIE_SECURE=true`. |
| `DEBUG` | `false` | Keep false in production. |
| `LOG_LEVEL` | `INFO` | Backend JSON log level. |
| `DATABASE_URL` | derived in Compose | `postgresql+psycopg://<user>:<password>@db:5432/<db>`. |
| `SECRET_KEY` | required | JWT signing secret, >= 32 chars, no `change-me`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `15` | Access JWT lifetime. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Refresh session lifetime. |
| `INVITATION_EXPIRE_DAYS` | `7` | Invitation link lifetime. |
| `CORS_ORIGINS` | `http://localhost:8080` | Comma-separated trusted origins; also enforced by auth Origin checks. |
| `FRONTEND_URL` | `http://localhost:8080` | Base URL used in invitation links. |
| `COOKIE_SECURE` | `true` | Must be true in production; keep true behind HTTPS. |
| `COOKIE_SAMESITE` | `lax` | Refresh cookie SameSite mode. |
| `DOCS_ENABLED` | `false` | Exposes `/docs`, `/redoc`, `/openapi.json` when true. |
| `RUN_MIGRATIONS` | `true` | Runs `alembic upgrade head` in the backend entrypoint. Set false only if migrations are managed separately. |
| `FRONTEND_BIND` | `127.0.0.1` | Host bind address for the `web` port; loopback is safest behind a reverse proxy. |
| `FRONTEND_PORT` | `8080` | Host port for `web`. |
| `VITE_API_URL` | `/api/v1` | Build-time frontend API base; keep same-origin in production. |

## Migrations, healthchecks, and startup order

- `db` has a `pg_isready` healthcheck. `backend` waits for `db` to become healthy.
- The backend entrypoint (`backend/docker-entrypoint.sh`) runs `alembic upgrade head` and then execs Uvicorn. If a migration fails, the container exits and the restart policy retries; check `docker compose logs backend`.
- The backend healthcheck calls `GET /health/ready` on `127.0.0.1:8000`, which executes `SELECT 1` against PostgreSQL. `web` waits for the backend to be healthy.
- `web` exposes `GET /healthz` (plain `ok`) for container and load-balancer checks.
- Set `RUN_MIGRATIONS=false` only when you run `docker compose run --rm backend alembic upgrade head` as a separate deployment step.

Useful commands:

```powershell
docker compose ps
docker compose logs -f backend
docker compose logs -f web db
docker compose restart backend
docker compose down          # keeps the postgres_data volume
docker compose down -v       # DESTROYS the database volume
```

## Production behind TLS

Recommended layout: a reverse proxy (Caddy, Traefik, nginx, or a cloud load balancer) terminates TLS and forwards to `http://127.0.0.1:8080`.

1. Point DNS at the host and obtain a certificate.
2. Keep `FRONTEND_BIND=127.0.0.1` so port 8080 is not directly exposed.
3. Set `CORS_ORIGINS=https://inventory.example.com` and `FRONTEND_URL=https://inventory.example.com`.
4. Keep `COOKIE_SECURE=true` and `ENVIRONMENT=production`.
5. Preserve `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` from the outer proxy. The nginx config maps an incoming `X-Forwarded-Proto` instead of overwriting it and passes it plus client IP headers to FastAPI.
6. Keep the backend API port unpublished; only `web` should be reachable.
7. Optionally add login/API rate limiting at the reverse proxy (deferred from v1 in the app).
8. `DOCS_ENABLED=false` is the default; enable only for trusted networks.

The `web` config emits `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`. API responses additionally receive `Cache-Control: no-store` from FastAPI. The strict CSP requires the theme bootstrap to be an external file (`/theme-init.js`), not an inline script.

## Backups and restore

Data lives in the named Docker volume `postgres_data`. Take logical backups with `pg_dump` inside the container and copy them out; this avoids shell encoding issues with binary streams on Windows.

### Create a backup

```powershell
New-Item -ItemType Directory -Force backups | Out-Null
docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/stockflow.dump'
docker compose cp db:/tmp/stockflow.dump ./backups/stockflow-2026-12-16.dump
docker compose exec db rm /tmp/stockflow.dump
```

- Use custom format (`-Fc`) for flexible restore and compression.
- Store backups off the host (object storage, another server) and encrypt them if they contain business data.
- Schedule backups (cron, Task Scheduler, or your backup system) and monitor failures.
- Test restores periodically into a scratch stack or database; an untested backup is not a backup.

### Restore a backup

Restoring overwrites live data. Stop the app containers first, then restore:

```powershell
docker compose stop web backend
docker compose cp ./backups/stockflow-2026-12-16.dump db:/tmp/stockflow.dump
docker compose exec db sh -c 'dropdb -U "$POSTGRES_USER" --if-exists --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB" && pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner /tmp/stockflow.dump'
docker compose exec db rm /tmp/stockflow.dump
docker compose start backend web
```

The `POSTGRES_USER` created by the Postgres image is a superuser, so `dropdb`/`createdb`/`pg_restore` work with it. After restore, check `docker compose ps` and `docker compose logs backend`, then sign in and verify products, stock movements, and reports. If you only need to restore individual tables, restore into a new database and migrate/copy selectively.

### Volume-level snapshots

The named volume also holds the PostgreSQL cluster. Snapshotting the raw volume while PostgreSQL is running can produce an inconsistent copy; prefer `pg_dump`, or stop `db` before taking a filesystem/volume snapshot.

## Updating the deployment

1. Take a backup.
2. Pull the new code and review release notes.
3. Rebuild and restart:
   ```powershell
   docker compose up -d --build
   ```
4. The backend runs Alembic migrations before serving traffic.
5. Verify `docker compose ps` health and a smoke request (`/healthz`, sign-in, dashboard).
6. For rollback, deploy the previous code image; if a migration is not backward-compatible, restore the pre-update backup.

## Security checklist

- [ ] Replaced `POSTGRES_PASSWORD` and `SECRET_KEY` with strong, unique secrets; `.env` is not committed.
- [ ] Public access is HTTPS-only; `COOKIE_SECURE=true` and `ENVIRONMENT=production`.
- [ ] `CORS_ORIGINS` and `FRONTEND_URL` match the exact HTTPS origin (no wildcard, no trailing slash).
- [ ] `FRONTEND_BIND=127.0.0.1` behind a reverse proxy; database and backend ports are not published.
- [ ] `DOCS_ENABLED=false` in production.
- [ ] Backups run on a schedule, are stored off-host, and restores are tested.
- [ ] Consider rate limiting and request-size limits at the reverse proxy/edge.
- [ ] Keep host packages, Docker Engine, images (`postgres:17-alpine`, `python:3.13-slim`, `node:24-alpine`, `nginx:1.28-alpine`), and Python/npm dependencies updated.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `POSTGRES_PASSWORD`, `SECRET_KEY` missing in `docker compose config` | Root `.env` missing or variable empty; copy `.env.example` and fill required values. |
| Backend exits on startup with `SECRET_KEY must not use a placeholder` or `COOKIE_SECURE must be true in production` | Replace placeholder `SECRET_KEY`, or set `COOKIE_SECURE=true` (or `ENVIRONMENT=development` for local-only testing). |
| Login succeeds but reload logs out | Serving over plain HTTP while `COOKIE_SECURE=true`; use HTTPS or `http://localhost`. |
| `403 csrf_origin_mismatch` | Browser origin is not listed in `CORS_ORIGINS`; add the exact scheme/host/port, no trailing slash. |
| `web` fails `proxy_pass` to `backend` | Backend container not running/healthy or DNS not ready; inspect `docker compose ps` and `docker compose logs backend`. |
| Port already in use | Change `FRONTEND_PORT` in `.env`. |
| Database data missing after `docker compose down` | `docker compose down -v` deleted the `postgres_data` volume; restore from backup. |
