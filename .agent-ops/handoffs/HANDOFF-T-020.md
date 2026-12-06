# HANDOFF — T-020: Final Review / Integration / Release Handoff

- **Task ID:** `T-020`
- **From:** `reviewer-integrator-agent`
- **To:** `master` → Human (release approval)
- **Base Commit:** `ea67df0` (`integration`)
- **Branch:** `integration` (fix branch `agent/reviewer-integrator/T-020-release-fixes` merged at `ddd2e18`)
- **Phase:** Wave 3 complete — awaiting release approval

---

## Mission

Close the two open Wave 3 defects, correct the notification mark-read contract drift, re-verify the whole workspace, and prepare the `integration → main` release handoff without touching `main`.

## Deliverables

| File | Change |
| :--- | :--- |
| `apps/api/src/modules/tasks/tasks.service.ts` | Emit `task:updated` after PATCH; move create/move emissions post-commit (ADR-005) |
| `apps/api/src/modules/tasks/tasks.emissions.test.ts` | New: 6 ordering/rollback regression tests |
| `apps/api/src/auth/middleware.ts` | Reject missing `Origin` (403) after cookie auth (401) |
| `apps/api/src/realtime/gateway.ts` | Attach `{ code, statusCode }` to serialized `connect_error` |
| `packages/contracts/src/notifications.ts` | `MarkNotificationReadResponseSchema = { notification }` |
| `packages/contracts/src/index.test.ts` | Contract test updated |
| `apps/web/src/features/notifications/NotificationsMenu.tsx` | Client type aligned |
| `tests/realtime/socket-auth.test.ts` | Wire-level assertion corrected (`message` + `data.code/statusCode`) |
| `.agent-ops/reports/REVIEW-T-020.md` | Review verdict `APPROVED` |
| `.agent-ops/reports/WAVE-3-VERIFICATION.md` | Full evidence table |
| `.agent-ops/decisions/ADR-007-*.md` | Notification API shape + Wave 3 process deviation |
| `README.md` | New run/verify guide |

## Verification Evidence (executed on `integration`, `ddd2e18`)

| Command | Result |
| :--- | :--- |
| `pnpm install --frozen-lockfile` | ✅ pass |
| `pnpm build` | ✅ pass |
| `pnpm typecheck` | ✅ pass |
| `pnpm lint` | ✅ 0 errors, 1 pre-existing warning |
| `pnpm format:check` | ✅ pass |
| `pnpm test` | ✅ contracts 10/10, api 50/50, web 19/19, tests 44/44 |
| `pnpm --filter @apm/tests test:e2e` | ✅ 3/3 |

Pre-fix baseline was 41/44 with three intentional probes red; all now green.

## Remaining Risks

- `column:*` events never emitted (OBS-T019-01) — deferred.
- Notification route paths differ from the Phase 2 proposal — recorded in `ADR-007`.
- `domainEvents` bus unused/inconsistent — deferred.
- E2E requires manually started servers.
- `AGENTS.md` still Phase-1 wording — governance change needs Human approval.

## Release Gate (HUMAN APPROVAL REQUIRED)

`main` is untouched at `d2c6901`. The following steps are **not** executed until the Human explicitly approves the `integration → main` release:

```bash
git checkout main && git pull --ff-only
git merge --no-ff integration -m "release: Wave 3 final integration (T-020)"
git tag -a v1.0.0 -m "CodeAlpha Task 3 — Wave 3 release"
git push origin main --tags
```

No direct `main` commits, no force-push.
