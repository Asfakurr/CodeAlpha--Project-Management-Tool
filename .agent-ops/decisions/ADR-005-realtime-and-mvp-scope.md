# ADR-005: MVP vs Bonus Scope and Real-Time WebSocket Strategy

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

1. **Phased Delivery Boundary (MVP First, Bonus Layered Cleanly):**
   - **MVP (Wave 1–2 — Required for CodeAlpha Task 3 Sign-Off):**
     - Auth (register, login, logout, refresh, `me`), group projects, member management (`OWNER`/`MEMBER`), boards & columns, task cards (create/edit/move/delete), task assignments, task comments, full PostgreSQL persistence, RBAC/IDOR enforcement, and automated test + E2E verification.
   - **Bonus (Wave 3 — Layered Without Destabilizing MVP):**
     - Persistent **In-App Notifications** (`TASK_ASSIGNED`, `COMMENT_ADDED`, `MEMBER_ADDED`) + **Real-Time Updates via Socket.IO**.
2. **Real-Time Transport:** **Socket.IO** attached to the existing Express `http.Server` (single backend port).
3. **Architecture Pattern ("REST for Writes, WebSocket for Push"):**
   - All mutations continue to flow through validated, RBAC-checked REST endpoints (`/api/v1/...`).
   - Only **after** the DB transaction commits does the service emit an internal typed domain event -> `realtime` gateway broadcasts to authorized rooms.
   - Avoids duplicated validation/auth logic between HTTP and WS handlers.
4. **Authentication, Rooms & Reconnect:**
   - Socket.IO `io.use` middleware verifies `HttpOnly` auth cookie + `Origin` at handshake; unauthenticated connections are rejected.
   - Personal room `user:<userId>` (auto-joined) for `notification:new`.
   - Board room `board:<boardId>` joined via `board:join` only after server verifies `ProjectMember` membership for that board's project. On `project:member_removed`, server forcefully evicts removed user sockets from affected `board:*` rooms.
   - Events: `task:created`, `task:updated`, `task:moved`, `task:deleted`, `column:created`, `column:updated`, `column:deleted`, `comment:created`, `comment:deleted`, `notification:new`, `project:member_removed`.
   - On client reconnect, `apps/web` re-joins the active board room and invalidates active TanStack Query board/notification caches (REST reconciliation — no server event-replay queue).

## Alternatives Considered

1. **Building WebSocket-based mutations from Day 1**
   - *Rejected:* Doubles auth/validation surface, blocks frontend/QA until WS is ready, and risks destabilizing the core MVP.
2. **Raw `ws` library instead of Socket.IO**
   - *Rejected:* Requires hand-rolling rooms, heartbeats, backoff reconnects, and multiplexing.
3. **Server-Sent Events (SSE) + REST**
   - *Viable Alternative:* Simpler one-way push, **but** CodeAlpha Task 3 explicitly mentions "Real-time updates using WebSockets", making Socket.IO directly aligned with the bonus specification.

## Reason

Separating core REST MVP from Bonus WebSockets/Notifications guarantees that required CodeAlpha functionality reaches a verified, shippable baseline before real-time complexity is layered on, while Socket.IO + post-commit push keeps the bonus integration small and clean.

## Tradeoffs

- **Pros:** Zero split-brain validation, graceful degradation if WS disconnects, simple reconnect reconciliation via TanStack Query invalidation.
- **Cons:** Two-step delivery requires frontend `RealtimeProvider` hooks to be designed cleanly in Wave 2 so Wave 3 plugs in without component rewrites.

## Consequences

- `apps/web` must use a canonical TanStack Query key factory and a `RealtimeProvider` adapter boundary from Wave 2 onward.
- `qa-test-agent` will verify core MVP on `integration` first, then run dedicated multi-client WebSocket auth & room-isolation tests in Wave 3.
