# Phase 4 Report — Frontend Foundation and Core Pages

Date: 2026-12-15

## Delivered

- React 19 + TypeScript 5.9 + Vite 8 SPA with Tailwind CSS 4 and shadcn-style Radix components.
- Design tokens: dark graphite surfaces with a purple accent, full light theme, Inter variable font bundled locally.
- App shell: sidebar navigation with live alert badge, topbar, breadcrumbs, global search (`Ctrl/⌘+K`), notifications popover, theme dropdown, user menu, and mobile navigation Sheet.
- Auth: first-run setup, login, logout, session restore via refresh cookie, invitation acceptance page, protected routes, silent refresh with single-flight retry.
- Role-aware UI:
  - Viewer sees no create/edit/import/restock/archive controls and only Profile + Appearance tabs in Settings.
  - Manager gets inventory actions but not Organization or Team settings.
  - Admin gets organization settings and team management.
- Pages:
  - Dashboard: five KPI cards, Stock Movement Overview area chart, Products by Category donut, Stock In vs Stock Out bars, Inventory Value by category bars, recent transactions, low-stock products, recently added products, quick actions.
  - Products: server-side search/filter/sort/pagination, include-archived switch, actions menu, CSV export, CSV import dialog, archive confirmation, restore.
  - Product detail: KPI row, product details, pricing/status card, paginated stock history, adjust-stock Sheet, archive/restore.
  - Product create/edit: RHF + Zod form, category/supplier selects, pricing, initial stock on create, read-only current stock on edit.
  - Categories: stats table, search, sort, pagination, create/edit dialog with color picker, delete confirmation.
  - Suppliers: list with search/sort/pagination, create/edit dialog, delete confirmation; detail page with stats, contacts, linked products, stock-in history, edit dialog.
  - Stock Movements: filters (type, category, date range, search, sort), pagination, StockMovementSheet for Stock In / Stock Out / Adjustment with ProductPicker and live resulting-stock preview.
  - Alerts: summary KPI cards, All/Low/Out tabs, category/search/sort filters, restock action.
  - Settings: profile and change password, organization profile (Admin), team members and invitations (Admin), appearance.
  - 403 and 404 pages; global ErrorBoundary; empty/error/loading states; toasts; tooltips; dialogs/sheets.
- Route-level code splitting via `React.lazy` + `Suspense`.

## Verification results

| Check | Result |
|---|---|
| `npm run typecheck` | passed |
| `npm run lint` | passed, 0 errors/warnings |
| `npm run build` | passed |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Backend `pytest` | 50 passed |
| Backend `ruff` / `mypy` | passed (71 files) |
| Manual browser E2E | passed for the flows listed below |

### Manual browser verification (real backend, real PostgreSQL)

1. First-run `/setup` redirected from `/login`, created “Demo Retail” with admin `admin@stockflow.demo`; landed on Dashboard.
2. Dashboard rendered live KPIs and Recharts charts after creating data.
3. Created category “Electronics” and supplier “Acme Supply Co.” through the UI.
4. Created product “Wireless Mouse” (SKU `WM-001`, initial quantity 10, min 5, cost 10.00, selling 15.00) with category and supplier; product detail showed quantity 10, value $100.00, and the initial Stock In movement.
5. Stock Out 4 via the Sheet: quantity changed to 6, history and toast updated.
6. Stock Out 2 more: quantity changed to 4, status switched to Low Stock, sidebar Alerts badge and notification bell count became 1.
7. Alerts page showed 1 Low Stock item and 0 Out of Stock items with the Restock action.
8. Global search `Ctrl+K` searched “Mouse” and returned the product with quantity; selecting results is wired to product/category/supplier destinations.
9. Created an invitation link in Settings → Team. Signed out, opened the invite link in a new tab, accepted as “Jamie Viewer”; redirected to Dashboard as Viewer.
10. Viewer Quick Actions showed only Review stock alerts and Browse stock history (no Add product / Receive stock / Write off stock); Viewer Settings showed only Profile and Appearance.
11. Appearance → Light switched the whole app to the light theme; dark/light tokens verified visually.
12. Signed back in as Admin via the login page; session restore worked.
13. Re-opened New Product after fixing a controlled/uncontrolled Select warning; console warnings were empty.

The only console error observed was the expected `401` on the initial `/api/v1/auth/refresh` call when no session cookie exists; it is handled silently by the auth provider.

## Bundle notes

- `index` chunk: 575.62 kB minified / 181.43 kB gzip (framework, router, query, Radix primitives).
- Lazy `DashboardPage` chunk: 492.28 kB / 136.90 kB gzip (includes Recharts).
- All other route chunks are small (auth pages 2.7–4.9 kB, product/category/supplier/movement pages 5–22 kB).
- `build.chunkSizeWarningLimit` is set to 650 kB; no warning is emitted.

## Notes and decisions

- **TypeScript 5.9.3** is pinned instead of the earlier 7.0.2 because `typescript-eslint` 8.x requires TypeScript `<6.1`. The stack requirement is still satisfied.
- ESLint 7’s new React Compiler rules (`react-hooks/set-state-in-effect`, `react-hooks/incompatible-library`) and `react-refresh/only-export-components` are disabled: the project intentionally resets pagination/dialog state from effects and uses React Hook Form `watch/reset`. Other recommended hook rules remain enabled.
- Frontend unit/component tests (Vitest + Testing Library) and Playwright E2E are scheduled for Phase 6; Phase 4 is verified by typecheck, lint, build, and manual browser E2E.
- Reports are intentionally not present in the navigation yet; Phase 5 adds the backend report endpoints and the Reports page. No dead link or placeholder page exists.
- Global search currently fans out to the existing products/categories/suppliers list endpoints; a consolidated `/search` endpoint is optional in Phase 5.
- CSV import UI, CSV export/template downloads, global search, and alert notifications were delivered in Phase 4 using the Phase 3 APIs. Phase 5 therefore focuses on reports.
- Local dev database `stockflow` contains the workspace created during manual verification: `Demo Retail`, admin `admin@stockflow.demo` / `AdminPass123!`, viewer `viewer2@stockflow.demo` / `ViewerPass123!`, category `Electronics`, supplier `Acme Supply Co.`, product `WM-001` with 4 units on hand, and one pending invitation for `viewer@stockflow.demo`. This data is local only; `stockflow_test` remains isolated and is truncated for every test.

## Next

Phase 5 — Reports and analytics: backend report endpoints with date/category/product filters, report CSV exports, Reports page with charts/tables, and report calculation tests.
