# ADR-004: Domain Model, Card Ordering, and REST API Contract

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

### 1. Conceptual Entity Hierarchy
`User` <-> `ProjectMember` <-> `Project` -> `Board` -> `BoardColumn` -> `Task` -> (`TaskAssignment`, `Comment`) + `Notification` (Bonus) + `RefreshToken`.

- **Board Model Decision:** **Project -> Board (1:N schema, auto-seeded 1 default board on project creation)** + **`BoardColumn` entity** (default 3 seeded columns: `To Do`, `In Progress`, `Done`; `OWNER` can rename/add/reorder/delete columns).
  - *Human Decision (2026-12-02):* Schema supports multiple boards per project, while the **MVP UI exposes only the project's default board** (no multi-board switcher in MVP).
  - *Why:* Supports Trello-style custom columns cleanly while keeping MVP UX immediate (creating a project automatically creates its default board and starter columns).
- **Card Ordering Strategy:** **Gap-indexed integer `position`** (`1000, 2000, 3000, ...` per `column_id`), computed inside a **database transaction** on `PATCH /api/v1/tasks/:taskId/move`. When the gap between neighbors shrinks to `<= 1`, the transaction deterministically rebalances the target column's positions (`1000, 2000, ...`).
  - *Why:* Far simpler and less bug-prone than LexoRank strings, yet avoids rewriting every row on normal drag-and-drop moves.
- **Task Priority & Due Date:** Include optional `priority` (`LOW | MEDIUM | HIGH`, default `MEDIUM`) and nullable `due_date` (`TIMESTAMPTZ`) on `Task`—low cost, high portfolio value, no extra tables.
- **Multi-Assignee Support:** `TaskAssignment` join table (`(task_id, user_id)` composite PK) enforces that every assignee is an active `ProjectMember` of the task's project. Removing a member from a project deletes their `TaskAssignment` rows in that project.

### 2. REST API Architecture (`/api/v1`)
- **Uniform Success Envelope:** `{ "data": <payload>, "meta"?: { "page", "limit", "total" } }`
- **Uniform Error Envelope:** `{ "error": { "code": "<MACHINE_CODE>", "message": "<summary>", "details"?: [...], "requestId": "<uuid>" } }`
- **Endpoint Groups:**
  - Auth: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`, `GET /auth/me`
  - Users: `GET /users/search?q=`, `PATCH /users/me`
  - Projects & Members: `GET/POST /projects`, `GET/PATCH/DELETE /projects/:projectId`, `GET/POST /projects/:projectId/members`, `PATCH/DELETE /projects/:projectId/members/:userId`
  - Boards & Columns: `GET/POST /projects/:projectId/boards`, `GET/PATCH/DELETE /boards/:boardId`, `POST /boards/:boardId/columns`, `PATCH/DELETE /columns/:columnId`
  - Tasks & Assignments: `POST /columns/:columnId/tasks`, `GET/PATCH/DELETE /tasks/:taskId`, `PATCH /tasks/:taskId/move`, `PUT /tasks/:taskId/assignees` (or `POST/DELETE .../assignees/:userId`)
  - Comments: `GET/POST /tasks/:taskId/comments`, `PATCH/DELETE /comments/:commentId`
  - Notifications (Bonus): `GET /notifications`, `PATCH /notifications/:notificationId/read`, `POST /notifications/read-all`
  - Health: `GET /health`

## Alternatives Considered

1. **Fixed `Task.status` enum (`TODO | IN_PROGRESS | DONE`) instead of `BoardColumn` table**
   - *Rejected:* Prevents users from renaming, adding, or reordering board columns (core Trello/Asana expectation).
2. **LexoRank string ordering**
   - *Rejected:* Unnecessary implementation complexity compared to transactional gap-indexed integers.
3. **Single `assignee_id` FK on `Task` instead of `TaskAssignment` join table**
   - *Rejected:* Limits tasks to one assignee; a join table is only ~10 lines of schema and supports single or multiple assignees cleanly.

## Reason

Balances clean relational modeling, Trello/Asana usability, atomic server-authoritative ordering, and predictable REST contracts for `frontend-agent` and `qa-test-agent`.

## Tradeoffs

- **Pros:** Supports custom columns, multiple assignees, predictable error codes, and clean REST-first MVP.
- **Cons:** Denormalizing `project_id` onto `Task` (or enforcing `column.board.project_id` consistency) requires transactional checks when creating/moving tasks so cross-project column injection is impossible.

## Consequences

- All DTO schemas and error codes will be codified in `packages/contracts/` during Wave 0.
- `Task` service must verify `targetColumn` belongs to the same `project_id` as the task on every move.
