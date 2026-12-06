# HANDOFF — T-019: Full QA / Security / E2E (Wave 3 Realtime + Notifications)

- **Task ID:** `T-019`
- **From:** `qa-test-agent`
- **To:** `master`, `reviewer-integrator-agent`, `backend-agent` (bug follow-up), `db-auth-agent` (socket-origin follow-up)
- **Base Commit:** `b8e32c5` (`integration`)
- **Branch:** `integration`
- **Phase:** Wave 3 (bonus realtime/notifications)
- **Task Commit:** local commit on `integration` containing this handoff (no push/merge)
- **QA Report:** `.agent-ops/reports/QA-T-019.md`

---

## Mission

Execute the approved T-019 QA plan for Wave 3 realtime + notifications:

1. Add live Socket.IO security/authorization tests (ADR-005 origin + cookie rules).
2. Add board-room membership/isolation and realtime task/comment event tests.
3. Add member-removal eviction tests (socket-level, mandatory).
4. Add realtime notification delivery tests.
5. Add notification REST API integration tests.
6. Add a Playwright E2E realtime notification flow (browser-level).
7. Reproduce known defect **D1** (`task:updated` missing on normal edits) as a BUG; do not fix.
8. Run the full verification suite, document evidence, and hand off.

**Approved plan adjustments implemented:**

- Missing `Origin` is treated as **rejected** per ADR-005 (cookie + Origin); tests assert 403 and currently fail (documented as BUG-T019-02).
- Socket-level eviction is mandatory; member-removal UI E2E was optional and is not included.
- Realtime security tests live in `tests/realtime/` (no separate `tests/security/` suite).

---

## Deliverables

### New / modified files

| File | Change |
| :--- | :--- |
| `tests/package.json` | Added devDependencies: `socket.io@^4.8.4`, `socket.io-client@^4.8.4`, `drizzle-orm@^0.45.4` (lockfile updated) |
| `tests/realtime/helpers.ts` | Live Socket.IO harness: ephemeral HTTP server + gateway bootstrap, allowed-origin auth config, typed `joinBoardRoom`, connect/error waiters |
| `tests/realtime/socket-auth.test.ts` | 7 tests — live + unit handshake authentication/authorization |
| `tests/realtime/board-rooms.test.ts` | 3 tests — member join, non-member 403, unknown board 404, cross-board isolation |
| `tests/realtime/member-removal-eviction.test.ts` | 2 tests — `project:member_removed`, eviction, post-removal access + no further board events |
| `tests/realtime/task-events.test.ts` | 5 tests — D1 repro, assignee-change baseline, move/delete/comment delivery |
| `tests/realtime/notification-events.test.ts` | 2 tests — `notification:new` comment fan-out and `TASK_ASSIGNED` |
| `tests/api/notifications.test.ts` | 4 tests — list/unread/mark-read/mark-all, ownership, validation, auth |
| `tests/e2e/realtime-notifications.spec.ts` | Playwright E2E — two-user live badge/toast/panel + mark-all-read |

No production code (`apps/**`, `packages/**`) was modified.

### Test counts

- New Vitest tests: **23** → 20 pass, 3 intentional failures (documented defects).
- New Playwright E2E: **1** → pass.
- Full `@apm/tests` workspace: **44 tests** → 41 pass, 3 intentional failures.

---

## Verification Evidence (executed on `integration`, base `b8e32c5`)

| Command | Result |
| :--- | :--- |
| `pnpm --filter @apm/contracts test` | ✅ 10/10 |
| `pnpm --filter @apm/api test` | ✅ 44/44 |
| `pnpm --filter @apm/web test` | ✅ 19/19 |
| `pnpm --filter @apm/tests test` | ⚠️ 41/44 — 3 intentional defect probes |
| `pnpm typecheck` | ✅ pass |
| `pnpm lint` | ✅ pass (1 pre-existing warning, `AuthContext.tsx:87`) |
| `pnpm format:check` | ✅ pass |
| `pnpm build` | ✅ pass |
| `pnpm --filter @apm/tests exec playwright test` | ✅ 3/3 (smoke, MVP, realtime notifications) — requires API `:4001` + web `:5173` running |
| `pnpm test` | contracts 10/10, api 44/44, web 19/19, tests 41/44 |

### Intentional failing tests (acceptance probes)

1. `realtime/task-events.test.ts` — BUG-T019-01 (`task:updated` missing after `PATCH /api/v1/tasks/:id`).
2. `realtime/socket-auth.test.ts` — BUG-T019-02, live: missing-Origin handshake connects instead of `403`.
3. `realtime/socket-auth.test.ts` — BUG-T019-02, unit: `verifySocketAuth` resolves with missing origin.

These use plain positive assertions; they will pass as soon as the backend is fixed — do not merge-gate on the red count without this note.

---

## Defects Opened / Confirmed

### BUG-T019-01 (D1) — `task:updated` never emitted on normal task edits

- **Owner:** `backend-agent`
- **Where:** `apps/api/src/modules/tasks/tasks.service.ts` (`updateTask`)
- **Symptom:** PATCH edit succeeds (200) but no `task:updated` broadcast; other clients stay stale until refetch.
- **Acceptance probe:** `tests/realtime/task-events.test.ts` → "BUG D1…" (currently red).

### BUG-T019-02 (D2) — Missing `Origin` accepted on socket handshake

- **Owner:** `db-auth-agent` (auth middleware) — or backend, per master routing
- **Where:** `apps/api/src/auth/middleware.ts` (`verifySocketAuth`)
- **Symptom:** handshake with valid cookie and no `Origin` connects; unit-level resolves.
- **Expected (approved):** reject `403 FORBIDDEN` when `Origin` is missing (ADR-005).
- **Acceptance probes:** 2 red tests in `tests/realtime/socket-auth.test.ts`.

### Observations (non-blocking, no tests added)

- **OBS-1:** `column:created|updated|deleted` are defined in contracts and consumed by the frontend, but the gateway never emits them; column PATCH/DELETE produce no broadcasts.
- **OBS-2:** Notification API shape drift vs Phase 2 proposal §9 (implemented `POST /notifications/read`, `POST /notifications/read/all`, `data.unreadCount`); tests assert the implemented contract.

---

## How to Run

```bash
# Realtime + API suites (needs Postgres :5433, apm_test)
pnpm --filter @apm/tests test

# Focused realtime suites
pnpm --filter @apm/tests exec vitest run realtime/

# E2E (start servers first)
pnpm --filter @apm/api dev   # with DATABASE_URL/JWT/CORS env for apm_test
pnpm --filter @apm/web dev
pnpm --filter @apm/tests exec playwright test
```

---

## Next Steps for Master / Reviewer

1. Review the `tests/**`, `pnpm-lock.yaml`, QA report and this handoff diff; QA made no production changes.
2. Route BUG-T019-01 to `backend-agent` and BUG-T019-02 to the auth owner; both have failing acceptance probes ready.
3. Keep the 3 intentional failures visible in integration until fixes land; the rest of the workspace is green.
4. Decide on OBS-1 (`column:*` emitters) as a follow-up task.
5. Authorize release/merge only after the defect probes flip green (or after an explicit human decision to defer D2).
