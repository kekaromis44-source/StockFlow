# Phase 7 Report - Deployment Preparation

Date: 2026-12-16

## Summary

Phase 7 packaged StockFlow for single-host Docker Compose deployment: backend and frontend production Dockerfiles, a non-root backend image that applies Alembic migrations on start, an nginx production container for the SPA with same-origin `/api/` proxying, strict security headers/CSP, healthchecks, a PostgreSQL volume, a complete root `.env.example`, and deployment/backup/restore documentation.

Docker is not installed on this machine, so container runtime commands (`docker compose config`, `docker compose up --build`) could not be executed. All configuration files were statically validated (Compose YAML parsed and cross-checked, config contracts inspected), and the production frontend build plus FastAPI production settings were verified in Chromium through a local server implementing the nginx SPA fallback, `/api/` proxy, security headers, and strict CSP.

## Delivered

### Container images

- `backend/Dockerfile`: `python:3.13-slim`, installs the project non-editable, creates and switches to a non-root `stockflow` user, exposes port 8000, includes a `/health/ready` Docker healthcheck, and runs `docker-entrypoint.sh`.
- `backend/docker-entrypoint.sh`: applies `alembic upgrade head` when `RUN_MIGRATIONS=true` (default), then `exec`s Uvicorn with proxy-header support. Migration failures stop startup and the Compose restart policy retries.
- `backend/.dockerignore`: excludes venv, caches, tests, env files, and logs from the build context.
- `frontend/Dockerfile`: multi-stage `node:24-alpine` build (`npm ci`, `npm run build`, `VITE_API_URL` build arg) into `nginx:1.28-alpine`, with a `/healthz` Docker healthcheck.
- `frontend/nginx.conf`: SPA fallback to `/index.html`, hashed `/assets/` caching, no-cache app routes, `/healthz`, `/api/` reverse proxy to `backend:8000` with forwarded client/proto/request-ID headers and 5 MB body limit (matching CSV import limit), and security headers:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
  - `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `server_tokens off`.
- `frontend/.dockerignore`: excludes `node_modules`, `dist`, env files, test artifacts, and logs.

### Frontend CSP readiness

- Moved the theme bootstrap from an inline `<script>` in `frontend/index.html` to `frontend/public/theme-init.js` (`<script src="/theme-init.js"></script>`) so production CSP can use `script-src 'self'` without hashes or `unsafe-inline`. Vite copies the file to `dist/theme-init.js`; existing theme behavior is preserved.

### Docker Compose

- `docker-compose.yml` defines `db`, `backend`, and `web`:
  - `db`: `postgres:17-alpine`, named volume `postgres_data`, `pg_isready` healthcheck, no published host port.
  - `backend`: builds `./backend`, waits for `db` healthy, internal `expose: 8000`, readiness healthcheck, production-oriented env defaults.
  - `web`: builds `./frontend` with `VITE_API_URL`, waits for `backend` healthy, publishes `127.0.0.1:${FRONTEND_PORT:-8080}:80` by default (`FRONTEND_BIND` overridable), `/healthz` healthcheck, restart policies.
- Root `.env.example` updated with all Compose variables, production defaults (`ENVIRONMENT=production`, `COOKIE_SECURE=true`, `DOCS_ENABLED=false`), loopback bind, secret-generation guidance, and URL-safe `POSTGRES_PASSWORD` note.

### Documentation

- Added `docs/DEPLOYMENT.md`: quick start, configuration reference, migrations/healthchecks, TLS reverse-proxy layout, backup/restore procedures using `pg_dump`/`docker compose cp`/`pg_restore`, update/rollback, security checklist, troubleshooting.
- Updated `README.md`, `docs/PLAN.md`, `docs/ARCHITECTURE.md`, `docs/SETUP.md`, `docs/DECISIONS.md`, `docs/SECURITY_REVIEW.md`, and `AGENTS.md`.

## Verification results

| Check | Result |
|---|---|
| `docker compose config` | Not run: Docker is not installed on this machine |
| `docker compose up --build` | Not run: Docker is not installed on this machine |
| Compose YAML parse + env key cross-check | passed (PyYAML in backend venv; services `db/backend/web`; all required env keys present; DB port unpublished; dependency health conditions and loopback bind verified) |
| Backend production settings validation | passed (`production`, `cookie_secure=true`, `docs_enabled=false`) |
| Backend `ruff check .` | passed |
| Backend `mypy app` | passed (75 source files) |
| Backend `pytest --cov=app --cov-report=term` | 64 passed, 95% coverage |
| Backend `alembic check` | no new upgrade operations |
| Frontend `npm run typecheck` | passed |
| Frontend `npm run lint` | passed |
| Frontend `npm test` | 46 passed (10 files) |
| Frontend `npm run build` | passed; `dist/theme-init.js` emitted, no inline scripts in `dist/index.html` |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Production preview headers/proxy/SPA verification (Chromium) | passed |
| Playwright `scripts/e2e_smoke.py --base-url http://localhost:8090` | passed against production build + FastAPI production settings |
| Playwright `scripts/e2e_ui_checks.py --base-url http://localhost:8090` | passed against production build + FastAPI production settings |

### Production preview verification details

Because Docker/nginx were unavailable, a temporary Python server served `frontend/dist` at `http://localhost:8090` with the same production behavior as `frontend/nginx.conf`: security headers including the strict CSP and HSTS, `/healthz`, no-cache SPA fallback for deep links, long-lived `/assets/` caching, and `/api/` reverse proxy to FastAPI running with `ENVIRONMENT=production`, `COOKIE_SECURE=true`, `DOCS_ENABLED=false`, and `CORS_ORIGINS=http://localhost:8090`.

Verified in Chromium:

- `/healthz` returns 200 with CSP/HSTS/frame/referrer/nosniff headers; `/api/v1/auth/setup-status` returns `Cache-Control: no-store`.
- Deep links (`/settings?tab=profile`, `/reports?tab=stock-flow`, `/products`) fall back to `index.html` with `Cache-Control: no-cache`; `/theme-init.js` loads; no inline `<script>` exists in built HTML.
- Theme bootstrap from external `/theme-init.js` applies `stockflow-theme=light` before React mounts under strict CSP.
- Admin login sets `stockflow_refresh` with `Secure`, `HttpOnly`, `SameSite=Lax`; reload refreshes successfully over `http://localhost:8090`.
- No CSP violations, page errors, or failed requests across login, dashboard, reports, and products.
- Full E2E smoke and UI regression scripts pass against the production build.

## Known limitation / next step

Run `docker compose config` and `docker compose up -d --build` on a host with Docker to runtime-verify image builds, nginx config loading, container healthchecks, and migration-on-start in the actual Compose network. The deployment guide explicitly calls this out and documents the expected commands and troubleshooting.

## Next

Phase 8 (or release hardening): runtime Docker verification on a Docker-capable host, optional CI pipeline, and production operational hardening (rate limiting at the edge, monitoring/alerting, automated backup verification).
