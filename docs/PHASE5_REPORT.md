# Phase 5 Report — Reports and Analytics

Date: 2026-12-15

## Delivered

### Backend

- `GET /api/v1/reports/inventory` — current inventory valuation:
  - summary: products, units, cost value, retail value, potential margin, low-stock/out-of-stock counts, categories;
  - value per category with product/unit counts and color;
  - most-stocked and lowest-stocked product lists;
  - paginated per-product valuation with search, category filter, archived toggle, and sorting by name, quantity, cost value, retail value, or status.
- `GET /api/v1/reports/inventory/export` — matching CSV export.
- `GET /api/v1/reports/stock-flow` — stock in, stock out, adjustments, and net change:
  - date range with day/week/month grouping;
  - category and product filters;
  - totals, movement counts, zero-filled time series, and per-category flow totals.
- `GET /api/v1/reports/stock-flow/export` — matching CSV export.
- `GET /api/v1/reports/movements` — filtered movement history:
  - totals for movements, units in, units out, adjustment delta, and net change;
  - search, type, category, product, date range, sort order, and pagination.
- `GET /api/v1/reports/movements/export` — matching CSV export.
- All report endpoints are readable by Admin, Manager, and Viewer. Every query is scoped to the caller's organization.
- Report queries live in `app/repositories/report_queries.py`; response assembly and CSV generation live in `app/services/report_service.py`; the router is `app/api/v1/reports.py`.
- Reused the existing movement filters, timezone-aware date bounds, and CSV helpers. CSV output includes a UTF-8 BOM and prefix protection against spreadsheet formula injection.

### Frontend

- `/reports` page with three tabs:
  - **Inventory Value** — five KPI cards, cost-vs-retail value per category chart, per-category table with share, most/lowest stocked lists, and a paginated valuation table with search, category, sort, and CSV export;
  - **Stock Flow** — date range, day/week/month grouping, category and product filters, KPI cards, composed in/out bars plus net line, per-category flow table, period breakdown, and CSV export;
  - **Movement History** — search, type/category/product/date filters, sort order, summary cards, paginated history table, and CSV export.
- Reports navigation item in the sidebar and an “Open reports” quick action on the Dashboard.
- Lazy-loaded route chunk, skeletons, empty states, error states with retry, responsive filter bars, and toasts for exports.
- Default stock-flow range follows the signed-in user's configured timezone.

### Tests

- Four new report integration tests:
  - inventory totals, category breakdown, extremes, filters, sorting, pagination, archived toggle, CSV content/formula neutralization, Viewer access;
  - stock flow totals, series, category/product filters, default range, weekly/monthly grouping, invalid and oversized ranges, CSV;
  - movement summary, filters, search, pagination, sort, invalid range, CSV/formula neutralization, Viewer access;
  - cross-organization isolation for report summaries, items, and exports.

## Verification results

| Check | Result |
|---|---|
| Backend `pytest` | 54 passed |
| Backend coverage | 95% |
| Backend `ruff` | passed |
| Backend `mypy app` | passed (75 files) |
| `alembic check` | no new upgrade operations |
| `npm run typecheck` | passed |
| `npm run lint` | passed, 0 errors/warnings |
| `npm run build` | passed |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Manual browser E2E (real backend/PostgreSQL) | passed |

### Manual browser verification

1. Signed in as Admin (`admin@stockflow.demo`) and opened Reports from the sidebar.
2. Inventory Value rendered live totals from `Demo Retail` data: $40 cost value, $60 retail value, 4 units, 1 low-stock product.
3. Stock Flow rendered Stock In 10, Stock Out 6, Net +4, and 3 movements with a 30-day daily series.
4. Switching the grouping to Weekly produced 5 weekly points (Nov 16 → Dec 14) with the movement in the last week.
5. Movement History rendered the three seeded movements with type, change, resulting stock, reason, and recording user.
6. Inventory search for a non-matching term showed the empty state and zeroed KPIs.
7. CSV export from both Admin and Viewer accounts triggered a download and success toast.
8. Signed out and signed in as Viewer (`viewer2@stockflow.demo`); Reports and CSV exports remained available as intended.
9. Hard reload on `/reports` restored the session through the refresh cookie.
10. Console errors during report browsing and export: none.

## Bundle notes

- `ReportsPage` chunk: 40.61 kB minified / 11.88 kB gzip.
- Shared Recharts chunk: 445.58 kB / 125.34 kB gzip.
- `index` chunk: 576.51 kB / 181.71 kB gzip.
- `build.chunkSizeWarningLimit` remains 650 kB; no warning is emitted.

## Notes and decisions

- Inventory valuation is current-value only; historical revaluation is intentionally out of scope.
- Stock-flow “net” is stock in minus stock out plus signed adjustment deltas, so it reconciles with quantity changes over the period.
- Stock-flow ranges are capped at 731 days; daily grouping is capped at 366 days to keep payloads bounded (weekly/monthly grouping is available for longer ranges).
- The UI sends plain `YYYY-MM-DD` dates; the backend converts them to UTC bounds using the organization timezone.
- Reports are read-only endpoints and have no write actions, so Viewer access does not require any additional role checks beyond authentication.
- Vite proxies `/api` in development. Because the backend enforces an Origin allow-list on refresh/logout, a non-default frontend port must be added to `CORS_ORIGINS` as well as used in the browser; this was needed while verifying on port 5180 because another local app occupied 5173.
- Frontend unit/component tests and Playwright E2E remain scheduled for Phase 6; Phase 5 is verified by backend integration tests, typecheck, lint, build, and manual browser E2E.

## Next

Phase 6 — Quality and polish: frontend component tests, Playwright smoke flow, security review, accessibility/responsive audit, and backend dependency cleanup (including the `httpx` test-client deprecation warning).
