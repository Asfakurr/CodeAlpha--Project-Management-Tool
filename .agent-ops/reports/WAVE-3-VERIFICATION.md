# Wave 3 Verification Report (`T-016`..`T-020`)

- **Branch:** `integration`
- **Verified commit:** `ddd2e18` (merge of `agent/reviewer-integrator/T-020-release-fixes` `891237b`)
- **Pre-fix base:** `ea67df0`
- **Database:** PostgreSQL 16 (`apm_dev`, `apm_test`) migrated through `0000_rainy_red_wolf.sql`
- **Scope Verified:**
  - `@apm/contracts` notification + realtime schemas (including the corrected `MarkNotificationReadResponseSchema`)
  - Express notifications REST module and Socket.IO realtime gateway (auth, rooms, eviction, events)
  - React realtime provider + notification UI/cache invalidation
  - Realtime task/comment/notification events, board-room isolation, member-removal eviction
  - Playwright E2E: smoke, MVP flow, realtime notifications

## Pre-fix Baseline (recorded `ea67df0`)

| Command | Result |
| :--- | :--- |
| `pnpm test` | ⚠️ contracts 10/10, api 44/44, web 19/19, tests 41/44 — 3 intentional defect probes red |

Red probes: BUG-T019-01 (`task:updated` missing), BUG-T019-02 ×2 (missing-Origin handshake accepted).

## Post-fix Evidence (recorded `ddd2e18`)

| Command | Result |
| :--- | :--- |
| `pnpm install --frozen-lockfile` | ✅ pass |
| `pnpm db:up` + `drizzle-kit migrate` (`apm_dev`, `apm_test`) | ✅ migrations applied |
| `pnpm build` | ✅ pass (Vite chunk-size warning only) |
| `pnpm typecheck` | ✅ pass (contracts, api, web, tests) |
| `pnpm lint` | ✅ 0 errors, 1 pre-existing warning (`apps/web/src/features/auth/AuthContext.tsx:87`) |
| `pnpm format:check` | ✅ all files match Prettier |
| `pnpm test` | ✅ contracts 10/10, api 50/50, web 19/19, tests 44/44 |
| `pnpm --filter @apm/tests test:e2e` | ✅ 3/3 (smoke, MVP flow, realtime notifications) |

### Defect closure

| Defect | Probe | Before | After |
| :--- | :--- | :--- | :--- |
| BUG-T019-01 | `realtime/task-events.test.ts` — `task:updated` on PATCH | ❌ timeout | ✅ emitted |
| BUG-T019-02 (live) | `realtime/socket-auth.test.ts` — missing Origin handshake | ❌ connected | ✅ `connect_error` 403/FORBIDDEN |
| BUG-T019-02 (unit) | `realtime/socket-auth.test.ts` — `verifySocketAuth` missing Origin | ❌ resolved | ✅ rejects 403/FORBIDDEN |

### New regression coverage

- `apps/api/src/modules/tasks/tasks.emissions.test.ts` (6 tests):
  - create/move emit only after transaction commit;
  - create/move rollback emits nothing;
  - update emits after success and not on 404.

## Test Inventory

| Workspace | Tests |
| :--- | :--- |
| `@apm/contracts` | 10 |
| `@apm/api` | 50 |
| `@apm/web` | 19 |
| `@apm/tests` | 44 |
| **Total Vitest** | **123** |
| Playwright E2E | 3 |

## Environment Notes

- Realtime suites require PostgreSQL on `:5433` and truncate/seed `apm_test` per test.
- E2E requires API `:4001` and web `:5173` running (no Playwright `webServer` block yet).
- Dev servers were already running from this repo (`tsx watch` + Vite) and reloaded the changed sources; E2E was executed against them.

## Deferred (non-blocking)

- OBS-T019-01: `column:*` events consumed but not emitted.
- Notification route-path drift vs Phase 2 proposal — see `ADR-007`.
- `domainEvents` bus vs direct gateway facade consolidation.
- Playwright `webServer` automation.
