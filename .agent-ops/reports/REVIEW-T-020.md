# Code Review Report — T-020 (Final Review / Integration / Release Handoff)

- **Task ID:** `T-020`
- **Branch:** `agent/reviewer-integrator/T-020-release-fixes` (`891237b`) → merged into `integration` (`ddd2e18`)
- **Base:** `integration` (`ea67df0`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED` (code + verification); `main` release still gated on Human approval

## Checked Files

Diff inspected via `git diff ea67df0...891237b` (8 files):

1. `apps/api/src/auth/middleware.ts` (`M`) — B2
2. `apps/api/src/modules/tasks/tasks.service.ts` (`M`) — B1 / B1b
3. `apps/api/src/modules/tasks/tasks.emissions.test.ts` (`A`) — new ordering/rollback tests
4. `apps/api/src/realtime/gateway.ts` (`M`) — structured `connect_error` data
5. `apps/web/src/features/notifications/NotificationsMenu.tsx` (`M`) — B3 client type
6. `packages/contracts/src/index.test.ts` (`M`) — B3 contract test
7. `packages/contracts/src/notifications.ts` (`M`) — B3 schema
8. `tests/realtime/socket-auth.test.ts` (`M`) — corrected wire-level assertion

## Findings

### B1 — `task:updated` missing on normal edits (`FIXED`)
- `updateTask` now calls `realtimeGateway.emitTaskUpdated(hydrated)` after the update and hydration succeed.
- Acceptance probe `tests/realtime/task-events.test.ts` flipped from red to green.

### B1b — emission ordering vs ADR-005 (`FIXED`)
- `createTask` and `moveTask` previously emitted inside `withTransaction`. Emissions now occur **after** the transaction promise resolves, so a rollback never broadcasts.
- `deleteTask` and `setTaskAssignees` were already post-commit and remain unchanged.
- New `tasks.emissions.test.ts` (6 tests) proves commit-before-emit ordering for create/move and that failed/rolled-back transactions emit nothing; `updateTask` emits only after a successful write and never on 404.

### B2 — missing `Origin` accepted on socket handshake (`FIXED`)
- `verifySocketAuth` now checks the access cookie first (401 `UNAUTHENTICATED`), then requires an allowlisted `Origin` (403 `FORBIDDEN` for missing or disallowed). This preserves `verifySocketAuth({}) → 401` and the gateway unauthenticated-handshake expectation while rejecting missing-Origin handshakes.
- `gateway.ts` attaches `{ code, statusCode }` to the serialized `connect_error` payload so clients receive machine-readable denial details.

### B3 — notification mark-read contract drift (`FIXED`)
- `MarkNotificationReadResponseSchema` is now `z.object({ notification: NotificationSchema })`, matching the route's `{ data: { notification } }` envelope.
- Contract test and web client type updated accordingly.

### Test correction (documented)
- The T-019 live probe asserted `err instanceof AppError` / `err.statusCode` on the **client** side. Socket.IO serializes middleware errors into a plain `Error` (`message` + optional `data`), so instance identity cannot cross the wire. The probe now asserts the observable message plus the new structured `data.code` / `data.statusCode`. The unit-level probe continues to assert the thrown `AppError` directly. Behaviour is unchanged; only the impossible assertion was corrected.

### Process note — Wave 3 branch deviation (`RECORDED, not rewritten`)
- Wave 3 commits (`b5444b2`, `047bf40`, `902f026`, `fa9e5fc`) landed directly on `integration` without `agent/*` feature branches or `REVIEW-T-016..T-019` reports, deviating from ADR-006. History is preserved; T-020 retroactively reviews the Wave 3 surface and records the deviation in `ADR-007`.

## Verification Evidence (on `integration`, merge `ddd2e18`)

| Command | Result |
| :--- | :--- |
| `pnpm install --frozen-lockfile` | ✅ pass |
| `pnpm --filter @apm/api db:migrate` (`apm_dev`, `apm_test`) | ✅ migrations applied |
| `pnpm build` | ✅ pass (Vite chunk-size warning only) |
| `pnpm typecheck` | ✅ pass (contracts, api, web, tests) |
| `pnpm lint` | ✅ 0 errors, 1 pre-existing warning (`AuthContext.tsx:87`) |
| `pnpm format:check` | ✅ pass |
| `pnpm test` | ✅ contracts 10/10, api 50/50, web 19/19, tests 44/44 |
| `pnpm --filter @apm/tests test:e2e` | ✅ 3/3 (smoke, MVP flow, realtime notifications) |

**Pre-fix baseline:** `@apm/tests` was 41/44 with the three intentional probes red (BUG-T019-01, BUG-T019-02 ×2). All three are green post-fix.

## Remaining Risks / Deferred

1. `column:created|updated|deleted` events are consumed by the web client but never emitted (OBS-T019-01) — deferred.
2. Notification route paths (`POST /notifications/read`, `/read/all`) differ from the Phase 2 proposal text — recorded in `ADR-007`, no code change.
3. `domainEvents` listeners exist in the gateway but services call the `realtimeGateway` facade directly — deferred consolidation.
4. Playwright has no `webServer` block; E2E requires manually started API `:4001` + web `:5173` — documented in `README.md`.
5. `AGENTS.md` still describes Phase 1 and states "no app code"; updating governance requires Human approval (ESCALATION raised).

## Release Gate

`integration → main` merge and the `v1.0.0` tag are **not** performed by this review. They require an explicit Human `ESCALATION` approval per `AGENTS.md` §4.6 and ADR-006. `main` remains at `d2c6901`.
