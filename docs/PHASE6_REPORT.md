# Phase 6 Report - Quality and Polish

Date: 2026-12-16

## Summary

Phase 6 completed the quality backlog from [QUALITY_AUDIT.md](QUALITY_AUDIT.md): frontend component tests, security review and hardening, URL-persisted list/report state, shared accessibility wiring, touch-target enlargement, settings/team UX fixes, and full verification including Playwright against the real backend and PostgreSQL.

## Delivered

### Frontend testing

- Vitest + jsdom + Testing Library setup (`vitest.config.ts`, `src/test/setup.ts`, `src/test/render.tsx`), with `npm test` (`vitest run`) and `npm run test:watch`.
- 46 component/unit tests across 10 files covering:
  - formatting and label helpers, API client refresh/retry/error handling (including draining failed refresh responses), pagination, `FormField` description/error wiring, `DataTable` scroll region/loading/empty states;
  - URL state and search-query hooks;
  - `ThemeToggle` radio semantics, `UserMenu` deep links/role visibility/sign-out;
  - Settings URL tabs, viewer tab fallback, and invitation revoke confirmation.

### URL-persisted UI state

- Added `useUrlParams` (defaults removed from URLs, unrelated query parameters preserved, synchronous multi-updates composed, page parsing/option validation).
- Wired into Reports tabs and all three report tabs, Products, Movements, Categories, Suppliers, Alerts, Supplier detail pagination, Settings tabs, and the Team page; search queries reset `page`; Back/Forward and reload restore the view.

### Accessibility and responsive polish

- `FormField` context wires `aria-describedby` and `aria-invalid` into `Input`, `Textarea`, `SelectTrigger`, and `ProductPicker` while preserving explicit attributes.
- `DataTable` renders a labelled, keyboard-focusable scroll region with a right-edge scroll affordance, loading status, and empty state; `ariaLabel` added to all table usages.
- Touch targets enlarged: 36px desktop buttons, 44px coarse-pointer buttons/inputs/selects/menu rows/switches, 44px dialog/sheet close buttons, 44px pagination on mobile, responsive tab heights, and normalized role select height. Production CSS confirmed `pointer:coarse` rules.
- `ThemeToggle` now uses RadioGroup/RadioItem semantics (`aria-checked`) with a labelled group.
- `UserMenu` deep links: Profile & settings, admin-only Workspace settings, and Appearance tabs.
- Settings: currency/timezone `<datalist>` suggestions, Team page URL state, and a confirmation dialog before revoking an invitation.

### Security and backend hardening

- Added Origin allow-list checks to setup, login, and accept-invitation (joining refresh/logout).
- Added API `Cache-Control: no-store`, restrictive API CSP, production-only HSTS, and middleware fallback sanitization for unhandled errors.
- Replaced `httpx` with `httpx2` for Starlette TestClient, removing the deprecation warning.
- Added `backend/tests/test_security.py` (8 tests) covering headers, HSTS, CORS, Origin/CSRF checks, cookie flags/config validation, JWT tampering/expiry/type, and error envelopes.
- Full review documented in [SECURITY_REVIEW.md](SECURITY_REVIEW.md).

### Bug fixed during real-app verification

- The API client returned early on a failed refresh without consuming the response body, leaving the browser request pending and blocking `networkidle` in Playwright. It now drains the response body; covered by a unit test. This removed a real resource-handling issue, not just a test workaround.

## Verification results

| Check | Result |
|---|---|
| Backend `pytest` | 64 passed |
| Backend coverage | 95% |
| Backend `ruff check .` | passed |
| Backend `mypy app` | passed (75 source files) |
| Backend `alembic check` | no new upgrade operations (exit 0) |
| Frontend `npm run typecheck` | passed |
| Frontend `npm run lint` | passed |
| Frontend `npm test` | 46 passed across 10 files |
| Frontend `npm run build` | passed |
| Frontend `npm audit --omit=dev` | 0 vulnerabilities |
| Playwright `scripts/e2e_smoke.py` | passed against real backend/PostgreSQL |
| Playwright `scripts/e2e_ui_checks.py` | passed against real backend/PostgreSQL |
| Additional real-app checks (desktop + touch emulation) | passed |

### Real-app verification highlights

- Playwright smoke: sign in, create product, report freshness check, stock in, invalid stock-out blocked, stock out, cleanup and archive.
- Playwright UI checks: report search focus, archived toggle, 320px overflow across report tabs, ProductPicker keyboard selection.
- Phase 6 checks in a real browser:
  - Products search persisted across reload, DataTable scroll region focusable, no 320px document overflow.
  - Reports tab persisted across reload (`?tab=stock-flow`).
  - ThemeToggle exposed 3 radio options, persisted Light/Dark, and updated the document theme.
  - UserMenu deep links opened Profile/Appearance settings tabs; admin organization tab showed datalist suggestions.
  - Team invitation created through the UI; Revoke required confirmation, Cancel preserved the invitation, confirm revoked it and removed the row.
  - Touch emulation confirmed `(pointer: coarse)` and >=44px targets for the theme button and New product action.

## Backlog status

Completed from the deferred list: URL persistence, shared `aria-describedby` wiring, touch-target enlargement, mobile table scroll affordances, invitation revoke confirmation, currency/timezone suggestions, UserMenu deep links, ThemeToggle radio semantics, and `httpx2` cleanup.

Still intentionally deferred (documented):

- Stock-flow CSV summary/category rows (changing the export contract should be a deliberate follow-up).
- Optional enter transitions for CSV import steps and invite-link reveal; optional ProductPicker consolidation onto `cmdk`.
- Production nginx security headers/CSP for the SPA and rate limiting (Phase 7 deployment prep).
- Refresh token rotation (accepted ADR-004 trade-off).

## Notes

- Local dev verification used frontend port 5180 with backend `CORS_ORIGINS` including `http://127.0.0.1:5180` because 5173 may be occupied by another local app.
- No schema changes or Alembic migrations were added.
- Demo workspace data remains `Wireless Mouse` (`WM-001`, 4 units) plus archived E2E products and their immutable movement history; the temporary E2E invitation was revoked during verification.

## Next

Phase 7 - Deployment preparation: Dockerfiles, Compose stack with PostgreSQL/backend/nginx, production nginx config (SPA fallback, `/api` proxy, security headers), migration-on-start, and healthchecks.
