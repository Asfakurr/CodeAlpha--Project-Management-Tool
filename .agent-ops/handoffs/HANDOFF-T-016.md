# HANDOFF — T-016: Notification + Realtime Event Contracts (Wave 3)

- **Task ID:** `T-016`
- **From:** `master`
- **To:** `backend-agent` (T-017), `frontend-agent` (T-018), `qa-test-agent` (T-019)
- **Base Commit:** `413f844` (`integration`)
- **Branch:** `integration`
- **Phase:** `phase-3-wave-2-complete-awaiting-wave-3-approval`

---

## Mission

Implement **T-016 only** for Wave 3: add the shared notification + realtime event contracts to `@apm/contracts`, record the approved contract-freeze exception lock, add focused contract tests, and produce this handoff. No API routes, persistence, Socket.IO, frontend, or UI work (T-017+).

## Implementation Summary

- Added `packages/contracts/src/notifications.ts` with the shared `NotificationSchema` (id, recipientId, projectId, taskId, type, payload, readAt, createdAt) and notification API response contracts (list, unread count, mark-one-read, mark-all-read).
- Added `packages/contracts/src/realtime.ts` with the ADR-005 realtime event names (`task:*`, `column:*`, `comment:*`, `notification:new`, `project:member_removed`) and strongly typed event payload schemas plus a discriminated `RealtimeEventSchema` union.
- Exported both new modules from the `packages/contracts/src/index.ts` barrel (existing exports untouched).
- Added the T-016 contract-freeze exception lock to `.agent-ops/state/locks.json` (smallest mechanism; existing schema preserved).
- Added focused Wave 3 contract tests in `packages/contracts/src/index.test.ts` (existing tests untouched).

## Delivered Files

1. `packages/contracts/src/notifications.ts` (new)
2. `packages/contracts/src/realtime.ts` (new)
3. `packages/contracts/src/index.ts` (modified — barrel exports)
4. `packages/contracts/src/index.test.ts` (modified — Wave 3 tests added)
5. `.agent-ops/state/locks.json` (modified — T-016 contract-freeze lock)

## Contract Additions

- **Notifications:** `NotificationTypeSchema` reuse (`TASK_ASSIGNED`, `COMMENT_ADDED`, `MEMBER_ADDED`); `NotificationSchema`; `NotificationListResponseSchema`; `UnreadCountResponseSchema`; mark-one-read request/response; mark-all-read request/response.
- **Realtime:** `RealtimeEventNameSchema` + per-event payload schemas + `RealtimeEventSchema` discriminated union (`task:created`, `task:updated`, `task:moved`, `task:deleted`, `column:created`, `column:updated`, `column:deleted`, `comment:created`, `comment:deleted`, `notification:new`, `project:member_removed`).

## Contract-Freeze Exception

- ADR-005 freezes contracts during waves; T-016 is the explicitly approved exception (Human approval gate satisfied).
- Lock recorded in `.agent-ops/state/locks.json` under `locks[]` with `taskId: "T-016"`, `resource: "packages/contracts/**"`, and the exception reason; existing schema/version preserved.

## Tests Added

- Wave 3 contract tests in `packages/contracts/src/index.test.ts` (`@apm/contracts Wave 3 notification and realtime schemas`, 6 tests): valid `TASK_ASSIGNED`/`COMMENT_ADDED`/`MEMBER_ADDED` notifications, invalid type rejection, missing required identifiers rejection, read/unread validation, notification API contract valid/invalid cases, realtime valid payloads for every ADR-005 event plus malformed payload rejection.

## Verification Executed & Observed Output

1. `pnpm --filter @apm/contracts test` → exit `0`; 10/10 tests passed (1 file).
2. `pnpm typecheck` → exit `0`; all workspaces passed (contracts, api, web, tests).
3. `pnpm lint` → exit `0`; only pre-existing warning in `apps/web/src/features/auth/AuthContext.tsx` (react-refresh).
4. `pnpm test` → exit `0`; contracts 10/10, api 38/38, web 4/4, tests 21/21 — all Wave 1–2 suites remain green.

## Known Limitations

- Contract-only deliverables; T-017 must implement persistence + REST endpoints + post-commit domain events / Socket.IO gateway; T-018 the frontend realtime bridge; T-019 the realtime QA suite.
- Notification API shapes are minimal/contract-level; persistence semantics (read/unread queries, pagination) deferred to T-017.

## Next Task

- **T-017:** Notification persistence + API endpoints + post-commit domain events / Socket.IO gateway.

## Commit Hash

- Commit: `b5444b2590bc6126464a4cd6d17bda592e764aa0`

## Boundaries

- Did not implement API routes, persistence, Socket.IO, realtime auth, frontend realtime, notification UI, or toasts (T-016 scope only).
- Did not install any packages or modify database schemas or existing contracts.
- Did not modify `main`; all changes on `integration`.
