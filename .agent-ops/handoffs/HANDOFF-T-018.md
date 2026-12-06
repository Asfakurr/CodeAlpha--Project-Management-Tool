# HANDOFF — T-018: Frontend Realtime + Notification UI (Wave 3)

- **Task ID:** `T-018`
- **From:** `frontend-agent`
- **To:** `master`, `qa-test-agent` (T-019), `reviewer-integrator-agent`
- **Base Commit:** `02ba825` (`integration`)
- **Branch:** `integration`
- **Phase:** Wave 3 (Bonus approved)

---

## Mission

Implement the **frontend** half of the Wave 3 realtime + notification bonus scope approved in ADR-005 and delivered by T-016/T-017:

1. Connect the React app to the existing Socket.IO gateway.
2. Maintain a clean socket lifecycle.
3. Receive realtime task/comment events and update/invalidate TanStack Query caches.
4. Receive `notification:new` and drive unread badge/list/toasts.
5. Mark one/all notifications read via the existing T-017 REST API.
6. Handle `project:member_removed` (current-user removal → leave board + redirect).
7. Preserve all existing auth, optimistic mutation, task, comment, and Kanban behavior.

No backend redesign; T-017 code was not touched.

## Implementation Summary

- Added a frontend realtime adapter under `apps/web/src/lib/realtime/`:
  - `RealtimeContext.ts` — context + `useRealtime()` boundary.
  - `RealtimeProvider.tsx` — socket lifecycle owner (mount/unmount/auth/board/reconnect handling).
  - `socket.ts` — env-aware socket origin resolver + connection options (cookie session, `withCredentials`, websocket-first).
- Added a minimal internal toast mechanism under `apps/web/src/lib/toast/`:
  - `ToastContext.ts`, `ToastProvider.tsx` — context + provider with auto-dismiss (5s), no new dependency.
- Added notification metadata helpers: `apps/web/src/lib/notifications.ts` (`getNotificationTitle`, `getNotificationMessage`).
- Added `NotificationsMenu` UI: bell + unread badge, dropdown list, mark-one-read, mark-all-read, empty state — mounted in the existing `RequireAuthLayout` header.
- Wired providers into `apps/web/src/app/App.tsx` (single app-wide realtime lifecycle):
  `QueryClientProvider > ToastProvider > AuthProvider > BrowserRouter > RealtimeProvider > Routes`.
- Extended the canonical query key factory with additive realtime-safe prefix keys:
  - `boards.all`, `tasks.all`, `notifications.all`, `notifications.unreadCount()`.
- Added smallest Vite dev proxy for `/socket.io` (with `ws: true`) preserving existing `/api` proxy.

## Files Changed

Implementation:
- `apps/web/package.json`, `pnpm-lock.yaml` (added `socket.io-client@^4.8.4`).
- `apps/web/src/app/App.tsx`
- `apps/web/src/features/auth/RequireAuthLayout.tsx`
- `apps/web/src/lib/queryKeys.ts`
- `apps/web/src/lib/notifications.ts` (new)
- `apps/web/src/lib/realtime/RealtimeContext.ts`, `RealtimeProvider.tsx`, `socket.ts` (new), `RealtimeProvider.test.tsx` (new)
- `apps/web/src/lib/toast/ToastContext.ts`, `ToastProvider.tsx` (new)
- `apps/web/src/features/notifications/NotificationsMenu.tsx`, `NotificationsMenu.test.tsx` (new)
- `apps/web/vite.config.ts`

## Dependency Changes

- Added `socket.io-client@^4.8.4` to `apps/web` only (backend already had `socket.io@^4.8.4` from T-017). No other dependencies added.

## Socket Lifecycle Design

- Provider connects only when an authenticated user exists (`user.id` from existing `AuthContext`); no tokens/user IDs are invented client-side — the backend `verifySocketAuth` continues to authenticate via HttpOnly cookie + Origin.
- Single socket per authenticated session via provider effect keyed on `userId`; cleanup disconnects + removes listeners on unmount/logout/user change.
- Connection options: `withCredentials: true`, `transports: ["websocket", "polling"]`, `reconnection: true`.
- Socket origin resolved from existing `VITE_API_BASE_URL` convention via `resolveRealtimeSocketUrl()` (strips `/api/<version>` prefix; falls back to same-origin).
- Reconnect (`connect` event): re-joins current board room + invalidates board/notification caches (REST reconciliation per ADR-005).
- Board changes: join/leave effect keyed on `[socket, boardId]` emits `board:join` / `board:leave` with exact T-017 protocol payloads (`{ boardId }`).

## Board-Room Lifecycle

- Current board derived from route pathname (`/projects/:projectId/boards/:boardId[/tasks/:taskId]).
- Lifecycle: authenticated → connect → determine board → `board:join` → receive events; board change → leave old → join new; reconnect → rejoin current; logout/unmount → cleanup/disconnect.

## Realtime Event Handling

- Single centralized listener via `socket.onAny` → payload validated with shared `RealtimeEventSchema.safeParse` (from `@apm/contracts`); malformed events ignored.
- `task:*`, `comment:*`, `column:*` → invalidate `tasks.all` + `boards.all` prefix queries (targeted, no full reload).
- `notification:new` → if `notification.recipientId === current user`, invalidate notifications cache + push minimal toast; REST/DB remains source of truth.
- `project:member_removed` → invalidate projects/boards/tasks; if it concerns the current user, leave board room + redirect to `/projects`.

## TanStack Query Strategy

- Used additive prefix keys (`boards.all`, `tasks.all`, `notifications.all`) for targeted realtime invalidation; no global `invalidateQueries()`.
- Existing optimistic mutations (task/comment) untouched; realtime invalidation only marks relevant prefixes stale.

## Notification UI / API Integration

- Bell + unread badge in `RequireAuthLayout` header; dropdown list; mark-one-read (`POST /notifications/read` with `{ notificationId }`) and mark-all-read (`POST /notifications/read/all`) via existing `apiFetch` + invalidate notifications cache.
- Uses shared notification contracts (`@apm/contracts`); no duplicated schemas.

## Member Removal Behavior

- Current-user removal: invalidate relevant caches, leave board room, navigate to `/projects`; backend remains authoritative.

## Tests Added

- `apps/web/src/lib/realtime/RealtimeProvider.test.tsx` (11 tests): unauth no-connect, connect + board join, task:updated/moved invalidation, comment:created invalidation, notification:new (self → toast + invalidate; other → ignore), malformed tolerance, board change leave/join, member-removal redirect, reconnect rejoin, unmount disconnect.
- `apps/web/src/features/notifications/NotificationsMenu.test.tsx` (3 tests): unread badge, notification list + mark-one-read, mark-all-read + invalidation.

## Verification Executed & Observed Output

1. `pnpm --filter @apm/web test` → exit `0`; 4 test files / **19 tests passed**.
2. `pnpm test` → exit `0`; contracts **10/10**, api **44/44**, web **19/19**, tests **21/21** passed.
3. `pnpm typecheck` → exit `0` (all workspaces).
4. `pnpm lint` → exit `0`; only pre-existing warning in `apps/web/src/features/auth/AuthContext.tsx` (react-refresh).
5. `pnpm format:check` → exit `0` clean.

## Commits

- `feat(web): add realtime socket bridge, notification UI, cache invalidation` (implementation + dependency + tests).
- `docs(handoff): add T-018 handoff record` (this document; includes structured-comms audit entry).

## Known Limitations

- No runtime (multi-client/live-server) socket tests — deferred to T-019 QA suite.
- `column:*` events are tolerated but backend does not emit mutation events yet (N/A by design).
- Member-removal redirect uses client-side navigation; authorization authority remains backend-side.

## Next Task

- **T-019:** Full realtime QA / security / E2E suite (multi-client socket auth/room isolation, notification REST coverage, live socket E2E).

## Commit Hash

- Implementation: (recorded post-commit)
- Handoff: (recorded post-commit)

## Boundaries

- Did not modify backend (`apps/api`) behavior; consumed T-017 realtime/notifications surface only.
- Did not implement T-019/T-020.
- Did not touch `main`; all work stayed on `integration`.

