# Skills-Based Quality Pass — Audit and Fixes

Date: 2026-12-15

This pass connected the agent skill library to the repository and applied the relevant skills to audit and harden StockFlow after Phase 5. No new product features or schema changes were introduced.

## Skills connected and applied

| Skill | How it was used |
|---|---|
| `using-superpowers` | Entry point for skill selection and process rules. |
| `brainstorming` | Scoped the pass, presented the design, and waited for approval before changes. |
| `writing-skills` | Determined project conventions belong in `AGENTS.md` rather than a custom duplicated skill. |
| `dispatching-parallel-agents` | Ran three independent read-only audits concurrently. |
| `requesting-code-review` / `receiving-code-review` | Reviewed the Phase 5 commit `ef8e4a4..9cd28a6` and verified each finding before fixing. |
| `web-design-guidelines`, `ui-ux-pro-max`, `frontend-design`, `emil-design-eng`, `apple-design` | UI, UX, responsive, contrast, and accessibility audit of the React SPA. |
| `find-animation-opportunities` | Read-only motion audit; only justified motion/reduced-motion changes were implemented. |
| `webapp-testing` | Wrote and ran Python Playwright browser checks against the real backend/PostgreSQL. |
| `test-driven-development` | Backend tests written and watched fail before hardening the queries; Playwright checks watched fail before UI fixes. |
| `verification-before-completion` | Full verification run before reporting or committing. |
| `finishing-a-development-branch` | Final integration and commit hygiene. |

Skills that were considered and intentionally not applied because they do not fit this product: `officecli-*`, academic/scientific/statistical/citation/peer-review skills, `sleek-design-mobile-apps`, `popo-public`, `free-model-setup`, `create-automation`, `web-artifacts-builder`, `morph-ppt*`.

## Connected project artifacts

- `AGENTS.md` — project map, commands, non-negotiable invariants, and a task → skill routing table for future sessions.
- `scripts/e2e_smoke.py` — Playwright smoke: sign in → create product → Reports freshness check → stock in → invalid stock-out blocked → stock out → stock availability/values → cleanup and archive.
- `scripts/e2e_ui_checks.py` — read-only Playwright checks: report search focus retention, `Include archived` toggle, 320px mobile overflow across all report tabs, and ProductPicker keyboard selection.
- `docs/SETUP.md` — how to run both E2E scripts and the CORS/origin note for non-default ports.

## Code review findings addressed

- **Report cache invalidation**: added `"reports"` to inventory and admin invalidation roots, so movements, product/category/org changes refresh cached reports.
- **Unmounted filter toolbars**: Inventory and Movements toolbars now stay mounted during loading and error states; `keepPreviousData` keeps prior results visible with `aria-busy`/dimmed content during refetches.
- **Unreachable archived toggle**: added an `Include archived` switch to Inventory Value, wired to query and CSV export.
- **Extra out-of-range page request**: removed the page-reset `useEffect`; page resets in filter handlers and through `useSearchQuery`'s commit callback.
- **Timezone bucketing coverage**: added deterministic `America/New_York` test data spanning local day, week, and month boundaries (UTC timestamps created via direct inserts to respect movement immutability).
- **Isolation coverage**: extended tests to stock-flow JSON/export, movement export, inventory export both directions, foreign category/product filters, and Viewer exports.
- **Defense-in-depth tenancy**: movement queries now also require `Product.organization_id = organization_id`; a failing test simulates a corrupted cross-org movement row and proves reports ignore it.
- **Minor UI fixes**: stock-flow default range uses calendar-date arithmetic across DST; Flow by Category shows Adjustment so `In − Out + Adjustment = Net`; date range fields wrap on narrow screens.

## UI/UX/accessibility fixes

- **Contrast tokens**: light `--success #166534`, `--warning #92400e`, `--destructive #b91c1c`, `--muted-foreground #5f5f6a`; split `--primary-text` (`#6d28d9` light / `#a78bfa` dark) and `--destructive-text` (`#b91c1c` light / `#f87171` dark) so text/icon uses meet contrast while solid fills keep white text. Dark primary fill set to `#7c3aed` and destructive to `#dc2626`; dark focus ring `#a78bfa`; focus rings use full opacity.
- **Reduced motion**: global `prefers-reduced-motion` rule; button press scale (`active:scale-[0.97]`) disabled under reduced motion; Tabs/Switch no longer use `transition-all`.
- **Charts**: `role="img"` with data summaries; empty states added for Dashboard movement overview and stock-in/out charts; dashed stroke patterns distinguish series; Recharts intro animations disabled.
- **Responsive overflow**: topbar wordmark hidden below `sm`; report `TabsList` starts left and scrolls; chart cards constrained with `min-w-0`/`grid-cols-1`; `DateRangeFields` uses a responsive grid. All three report tabs verified at 320px with no document horizontal overflow.
- **Touch/accessibility semantics**: dialog/sheet close buttons are 40px with hover area and reserved header padding; pagination controls enlarge to 40px on mobile; `FormField` required marker is screen-reader labelled; DataTable/ReportSkeleton expose loading status; `CardTitle` renders `h2`; ErrorState renders `h2`.
- **StockMovementSheet**: live over-stock and no-op adjustment errors now appear on the field, set `aria-invalid`, and disable submit until corrected (server remains the authority).
- **ProductPicker**: replaced the misused button `role="combobox"` with a trigger button + input combobox/listbox pattern, `aria-controls`, `aria-activedescendant`, option roles/`aria-selected`, `tabIndex={-1}`, and ArrowUp/ArrowDown/Enter keyboard selection with scroll-into-view.
- **Quick wins**: healthy notifications empty state uses `CheckCircle2`; global search shows `Ctrl K` vs `⌘K` per platform; `<meta name="theme-color">` follows the active theme; ErrorBoundary uses `Button`; PageHeader breaks long words; ConfirmDialog shows a spinner with `aria-busy`; Products export shows `Exporting…`; Stock Flow label aligned to `Clear filters`.
- **Toast placement**: Sonner toasts moved to `bottom-right` after Playwright showed top-right toasts intercepting header actions such as `Adjust stock`.

## Deferred to Phase 6 (documented, not forgotten)

- URL persistence for report tab/filter/page state and list pages (refresh/Back/share survives).
- Full `aria-describedby` wiring for every `FormField` control type (text inputs are the easy path; Radix Select/ProductPicker/custom children need a shared field-context approach).
- Touch-target enlargement for dropdown menu rows, switches, and remaining 32px controls; 44px target audit.
- Mobile card/list view or scroll affordances for wide Products/Movements tables.
- Invitation revoke confirmation; currency/timezone pickers; UserMenu deep links; ThemeToggle radio semantics.
- Optional enter transitions for CSV import steps and invite-link reveal; optional ProductPicker consolidation onto `cmdk`.
- Stock-flow CSV summary/category rows (current CSV intentionally mirrors the period breakdown; changing the contract should be a deliberate decision).
- `httpx`/`httpx2` TestClient deprecation warning cleanup.

> Phase 6 completion status: this audit was produced before Phase 6. The deferred backlog above (except the intentional deferrals listed in [PHASE6_REPORT.md](PHASE6_REPORT.md)) was implemented in Phase 6; see that report for final verification results.

## Verification results

| Check | Result |
|---|---|
| Backend `pytest` | 56 passed (2 new report test suites; existing tests updated) |
| Backend coverage | 95% |
| Backend `ruff` | passed |
| Backend `mypy app` | passed (75 files) |
| `alembic check` | no new upgrade operations |
| `npm run typecheck` | passed |
| `npm run lint` | passed |
| `npm run build` | passed |
| `npm audit --omit=dev` | 0 vulnerabilities (dependencies unchanged) |
| Playwright `scripts/e2e_smoke.py` | passed against real backend/PostgreSQL |
| Playwright `scripts/e2e_ui_checks.py` | passed against real backend/PostgreSQL |

### Playwright verification highlights

- Report search keeps keyboard focus while the debounced query reloads.
- `Include archived` toggles and requests `include_archived=true`.
- Inventory, Stock Flow, and Movement History have no horizontal document overflow at 320px; date inputs stay inside the viewport.
- ProductPicker filters via debounced search and selects with ArrowDown + Enter; selection updates the Stock Flow report query.
- StockMovementSheet close button has a 40×40 target; invalid Stock Out shows the error, marks the field invalid, and disables submit; valid input proceeds.
- Report cache freshness: after creating a product (0 units), viewing its report, then recording Stock In/Out, the report refetches and shows the new quantity.
- Light and dark theme screenshots checked manually; tokens confirmed in the production CSS bundle.

## Local dev data note

Playwright runs create uniquely named `E2E Smoke …` products and normally archive them after verification. A leftover active product from a failed pre-fix run was cleaned up through the real API (stocked out and archived). The demo workspace remains `Wireless Mouse` (`WM-001`, 4 units) plus archived E2E products and their immutable movement history.
