# HANDOFF — T-017: Notifications Backend + Socket.IO Realtime Gateway (Wave 3)

- **Task ID:** `T-017`
- **From:** `master`
- **To:** `frontend-agent` (T-018), `qa-test-agent` (T-019), `reviewer-integrator-agent`
- **Base Commit:** `6b7f33679a86a8252bf6d4b8baaf39c48f98b41f` (`integration`)
- **Branch:** `integration`
- **Phase:** Wave 3 (Bonus approved)

---

## Mission

Implement **T-017 only** for Wave 3: notification REST API + creation flows, post-commit domain-event emission, and the Socket.IO realtime gateway. No frontend work, no T-018/019/020.

## Objective

1. Notification backend module (list / unread count / mark-one-read / mark-all-read / create).
2. Notification REST API under `/api/v1/notifications`.
3. Post-commit domain-event emission for task/comment/member events.
4. Socket.IO gateway on the existing Express `http.Server` with auth, rooms, eviction.

## Implementation Summary

- Added `apps/api/src/modules/notifications/` (`notifications.repository.ts`, `notifications.service.ts`, `notifications.routes.ts`, `notifications.service.test.ts`): recipient-scoped list/unread/mark-read/mark-all-read + `createNotification` + `selectCommentNotificationRecipients` (excludes comment author, dedupes).
- Added `apps/api/src/realtime/` (`events.ts`, `gateway.ts`, `index.ts`, `gateway.test.ts`): internal `DomainEventEmitter` + typed realtime events, `RealtimeGateway` (Socket.IO `io.use` auth via existing `verifySocketAuth`, personal room `user:<id>`, `board:join` membership-checked room `board:<boardId>`, `board:leave`, disconnect cleanup, member-removal eviction), facade `realtimeGateway` with graceful no-op when gateway not initialized.
- Wired `/api/v1/notifications` into `createApp` (behind existing `verifyOriginAndCsrf` + `authenticate`).
- Attached Socket.IO gateway to the existing Express `http.Server` in `server.ts` (`new Server(server, { cors, credentials })`).
- Integrated post-commit emissions: task created/updated/moved/deleted, comment created, notification created, member removed.
- Added `socket.io@^4.8.4` dependency to `apps/api` (pnpm install).

## Files Changed

- `apps/api/package.json`, `pnpm-lock.yaml`
- `apps/api/src/app.ts`
- `apps/api/src/server.ts`
- `apps/api/src/modules/notifications/*` (new)
- `apps/api/src/realtime/*` (new)
- `apps/api/src/modules/tasks/tasks.service.ts`, `tasks.routes.ts`, `tasks.repository.ts`
- `apps/api/src/modules/comments/comments.service.ts`
- `apps/api/src/modules/projects/projects.service.ts`

## Dependencies Added

- `socket.io@^4.8.4` (backend only; no frontend/client or UI deps).

## Notification API

- `GET /api/v1/notifications` → `{ data: { notifications } }`
- `GET /api/v1/notifications/unread-count` → `{ data: { unreadCount } }`
- `POST /api/v1/notifications/read` (`{ notificationId }`) → `{ data: { notification } }` (403 if not recipient)
- `POST /api/v1/notifications/read/all` → `{ data: { unreadCount } }`

## Notification Creation Semantics

- `TASK_ASSIGNED`: on task assignee change (post-commit; only newly assigned recipients).
- `COMMENT_ADDED`: on comment create; recipients = task assignees excluding comment author.
- `MEMBER_ADDED`: on project member add; recipient = new member.

## Socket.IO Architecture / Auth / Rooms / Eviction / Events

- Gateway on existing Express http server; handshake via existing `verifySocketAuth` (cookie + Origin); unauthenticated rejected, invalid Origin rejected.
- Personal room `user:<userId>` auto-joined; board room `board:<boardId>` via membership-checked `board:join`; non-member rejected.
- `project:member_removed` → emit + evict removed user's sockets from rooms.

## Tests

- `apps/api/src/modules/notifications/notifications.service.test.ts` (recipient selection).
- `apps/api/src/realtime/gateway.test.ts` (task:deleted / notification:new emit payloads, unauthenticated socket rejection).

## Verification Executed & Observed Output

1. `pnpm --filter @apm/api typecheck` → exit 0.
2. `pnpm --filter @apm/api test` → exit 0; 6 files / 44 tests passed.
3. `pnpm test` → exit 0; contracts 10/10, api 44/44, web 4/4, tests 21/21.
4. `pnpm lint` → exit 0 (only pre-existing AuthContext warning).
5. `pnpm format:check` → clean.

## Known Limitations

- Socket.IO server started in `server.ts`; no runtime socket tests (multi-client QA deferred to T-019).
- Notification REST behaviors requiring DB (list/ownership) covered by existing QA suites direction (T-019).
- `task:created`/`task:updated` broadcasts resolve board via column; `task:deleted` uses captured boardId.

## Next Task

- **T-018**: Frontend realtime bridge (Socket.IO client), notification UI, invalidation/toasts.

## Commit Hash

- Commit: `047bf401f65b88d38240476696d93604ae25b5df` — `feat(api): add notifications and realtime gateway`
