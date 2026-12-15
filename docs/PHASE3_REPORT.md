# Phase 3 Report — Core Inventory Backend

Date: 2026-12-15

## Delivered

- Categories: list with active product counts and stock value, search, sorting, pagination, CRUD, unique case-insensitive name, deletion blocked while products reference the category (including archived products).
- Suppliers: list/detail with product counts and stock-in statistics, search, sorting, pagination, CRUD, unique name, deletion blocked by products or stock-movement history, stock-in history endpoint.
- Products: create with optional `initial_quantity` (creates an initial `stock_in` movement atomically), update without any ability to change quantity, archive (blocked while stock remains), restore, SKU and barcode uniqueness per organization, search by name/SKU/barcode, filters, whitelisted sorting, pagination.
- Stock movements: stock-in, stock-out, and adjustment operations; `SELECT ... FOR UPDATE` product row lock; negative stock blocked in service and by DB constraints; immutable history with filters and pagination; no update/delete endpoints.
- Alerts: `/alerts/summary` and filtered `/alerts` list (out-of-stock first, then low-stock, ordered by quantity and name).
- Dashboard: KPI row, movement overview counts, stock-in vs stock-out quantities, inventory value by category, product count by category, recent transactions, low-stock products, recently added products.
- CSV: filtered product export with UTF-8 BOM and spreadsheet formula-injection protection; header-only import template; atomic import with dry-run validation, row/field errors, duplicate checks, category/supplier lookup, and initial stock movements created for non-zero quantities.
- 15 new integration tests; total suite is 50 tests.

## API endpoints added

| Method | Path | Access |
|---|---|---|
| GET/POST | `/api/v1/categories` | Read: any auth; create: Admin/Manager |
| GET/PATCH/DELETE | `/api/v1/categories/{category_id}` | Read: any auth; write: Admin/Manager |
| GET/POST | `/api/v1/suppliers` | Read: any auth; create: Admin/Manager |
| GET/PATCH/DELETE | `/api/v1/suppliers/{supplier_id}` | Read: any auth; write: Admin/Manager |
| GET | `/api/v1/suppliers/{supplier_id}/stock-ins` | Any auth |
| GET/POST | `/api/v1/products` | Read: any auth; create: Admin/Manager |
| GET/PATCH/DELETE | `/api/v1/products/{product_id}` | Read: any auth; write: Admin/Manager |
| POST | `/api/v1/products/{product_id}/restore` | Admin/Manager |
| GET | `/api/v1/products/export` | Any auth |
| GET | `/api/v1/products/import-template` | Any auth |
| POST | `/api/v1/products/import?dry_run=true|false` | Admin/Manager |
| GET/POST | `/api/v1/stock-movements` | Read: any auth; create: Admin/Manager |
| GET | `/api/v1/stock-movements/{movement_id}` | Any auth |
| GET | `/api/v1/alerts` and `/api/v1/alerts/summary` | Any auth |
| GET | `/api/v1/dashboard?days=7..90` | Any auth |

## Business rules and security

- Product create accepts `initial_quantity`, never `quantity`; a non-zero initial quantity creates a `stock_in` movement with reason `Initial stock` in the same transaction.
- Product PATCH rejects `quantity`/`initial_quantity` via `extra="forbid"`; quantity changes only through `/stock-movements`.
- Archiving is blocked while `quantity > 0` (`409 product_has_stock`); archived products are hidden from default lists, alerts, and dashboard, and reject new movements (`409 product_archived`).
- Category deletion is blocked if any product references it, including archived products.
- Supplier deletion is blocked by products or by stock-movement rows that reference the supplier snapshot.
- Stock-out beyond available balance returns `409 insufficient_stock` with `{available, requested}` and creates no movement.
- Stock operations use explicit transactions and row locks; the concurrent test runs 5 parallel stock-out operations of 30 units from 100 and verifies exactly 3 succeed, 2 fail, final stock is 10, and four movement rows exist.
- Stock movement update/delete remains blocked both by API design (405) and by the PostgreSQL trigger.
- Viewer can read all inventory data, alerts, dashboard, and export products, but cannot mutate or import.
- Cross-organization IDs return `404`; cross-organization category/supplier references in product create return `400 invalid_category` / `invalid_supplier`.
- CSV import is atomic: any row error causes `422 import_validation_failed` with `{total_rows, valid_rows, invalid_rows, errors}` and creates nothing. Dry-run returns the same validation report with HTTP 200 and never writes.
- CSV import supports UTF-8 (with or without BOM) and Windows-1251 fallback, limits files to 5 MB and 1000 rows, and rejects unknown/missing headers.
- Decimal fields are serialized as strings (for example `"195.00"`); money arithmetic stays in `Decimal`/`numeric(12,2)`.

## Verification results

| Check | Result |
|---|---|
| `pytest -o addopts="" -q` | 50 passed, 1 warning |
| `pytest --cov=app` | 95% coverage (2655 statements, 146 missed) |
| `ruff check .` | passed |
| `mypy app` | passed, 71 source files |
| `alembic check` | No new upgrade operations detected |
| `pip check` | No broken requirements found |
| Live uvicorn smoke | `/health` ok; OpenAPI has 31 paths |
| Frontend build | passed (unchanged Phase 1 shell) |

Test groups added: categories (3), suppliers (2), products (3), stock movements (2, including concurrency), alerts/dashboard (2), CSV (3). Previous 35 tests still pass.

## Notes

- No new Alembic migration was required in Phase 3: all inventory tables, constraints, indexes, and the immutability trigger were created in the Phase 2 initial migration.
- `pg_trgm` remains available but unused; product search currently uses escaped `ILIKE`.
- The TestClient warning about `httpx` vs `httpx2` remains a third-party deprecation warning without effect on tests.
- The frontend is still the minimal Phase 1 shell.

## Next

Phase 4 — Frontend foundation and core pages: design system, app shell, auth/setup/invite, dashboard, products, categories, suppliers, stock movements, alerts, settings.
