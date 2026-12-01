# Phase 2 Proposed Application Architecture — CodeAlpha Task 3 (Collaborative Project Management Tool)

- **Status:** `PROPOSED — AWAITING HUMAN APPROVAL`
- **Phase:** `phase-2-architecture-proposal`
- **Prepared By:** `master` (with read-only domain inputs from `db-auth-agent`, `backend-agent`, `frontend-agent`, `qa-test-agent`, `reviewer-integrator-agent`)
- **ADRs:** [ADR-001](../decisions/ADR-001-tech-stack-and-monorepo.md), [ADR-002](../decisions/ADR-002-database-and-orm.md), [ADR-003](../decisions/ADR-003-auth-rbac-and-security.md), [ADR-004](../decisions/ADR-004-domain-model-and-api-contract.md), [ADR-005](../decisions/ADR-005-realtime-and-mvp-scope.md), [ADR-006](../decisions/ADR-006-agent-ownership-and-git-workflow.md)

---

## 1. Technology Stack (`REQUIRED` vs `OPTIONAL` vs `OVERENGINEERING`)

### Frontend (`apps/web/`)
- **REQUIRED:**
  - Framework & Build: **React 18/19 + TypeScript + Vite (SPA)**
  - Routing: **React Router**
  - Server State: **TanStack Query (React Query)**
  - Client UI State: **React Context (auth/session)** + minimal **Zustand** (UI/filter/connection indicators)
  - Styling & Accessible Primitives: **Tailwind CSS + Radix UI primitives (shadcn/ui pattern)**
  - Forms & Validation: **React Hook Form + Zod (`@hookform/resolvers/zod`)**
- **OPTIONAL (High-Value):**
  - Drag-and-drop: **`@dnd-kit/core` + `@dnd-kit/sortable`** (paired with accessible "Move to column" dropdown fallback)
  - Notifications & Feedback: **`sonner`** toast notifications + **`socket.io-client`** (Wave 3 Bonus)
- **OVERENGINEERING:** Next.js SSR/RSC, Redux Toolkit/MobX, GraphQL/Apollo, CRDTs/Yjs, micro-frontends.

### Backend (`apps/api/`)
- **REQUIRED:**
  - Runtime & Language: **Node.js (v26.13.1 observed locally) + TypeScript**
  - Framework: **Express 5** (modular monolith)
  - API Architecture: **REST `/api/v1`** with shared Zod schemas in `packages/contracts/`
  - Validation & Security Middleware: **Zod**, `helmet`, strict `cors`, `pino` structured logging
  - Authentication: **`HttpOnly` Cookie Access JWT (15m) + DB-backed Rotating Refresh Token Cookie (7d)**, `crypto.scrypt` (or `argon2` verified on Node 26)
- **OPTIONAL:** `express-rate-limit` on auth/write routes, OpenAPI spec generation via `zod-to-openapi`, **Socket.IO** attached to Express `http.Server` (Wave 3 Bonus).
- **OVERENGINEERING:** Microservices, NestJS DI boilerplate, Kafka/RabbitMQ, Redis event bus/clustering, CQRS/Event Sourcing, GraphQL.

### Database (`apps/api/src/db/`)
- **REQUIRED:** **PostgreSQL 16** (via Docker Compose locally) + **Drizzle ORM (`drizzle-orm` + `pg` + `drizzle-kit`)** with SQL migrations, FK constraints, transactions, and deterministic seed script.
  - *Fallback option for Human choice:* SQLite if Docker Desktop will not be run locally (trades away Postgres concurrency/enum parity).
- **OPTIONAL:** `drizzle-kit studio` for local DB inspection.
- **OVERENGINEERING:** Multi-tenant sharding, Redis caching tier, global soft-delete frameworks, event-sourcing tables.

### Infrastructure & Tooling
- **REQUIRED:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/contracts`, `tests`), `.env` (gitignored) + `.env.example`, `docker-compose.yml` (PostgreSQL dev + test DB), centralized Wave 0 dependency installation.
- **OPTIONAL:** Production containerized API (Docker/Render/Railway) + static SPA hosting (Vercel/Cloudflare/Nginx) + managed PostgreSQL (Neon/Supabase/RDS).
- **OVERENGINEERING:** Kubernetes, Terraform, multi-region replication, service meshes.

---

## 2. Overall System Architecture

```text
User (Browser)
  │
  ├── HTTPS / REST (/api/v1/*) + HttpOnly Cookies ──────────────────────┐
  │                                                                     ▼
  │   Frontend SPA (apps/web: React + Vite + TanStack Query)     Express 5 API (apps/api)
  │                                                                     │
  │   ┌─────────────────────────────────────────────────────────────────┤
  │   │ Middleware: requestId -> cors -> helmet -> authenticate (JWT/   │
  │   │             cookie) -> validate (Zod) -> requireProjectRole     │
  │   └───────────────────────────────┬─────────────────────────────────┘
  │                                   ▼
  │                         Domain Services (projects, boards, tasks, comments, notifications)
  │                           │                           │
  │                           ▼                           ▼ (post-commit domain event)
  │                 Drizzle Repositories            Socket.IO Gateway (Wave 3 Bonus)
  │                           │                           │
  │                           ▼                           │
  │                 PostgreSQL 16 (Docker / Managed)      │
  │                                                       ▼
  └── WebSocket (Socket.IO, cookie auth + board:<id> / user:<id> rooms) ◄──┘
```

### Trust Boundaries & External Dependencies
- **Trust Boundary 1 (Browser <-> API/WS):** All client input, URL params, query params, and cookie/origin headers are untrusted. Validated via Zod and authenticated via `db-auth-agent` middleware.
- **Trust Boundary 2 (Authenticated User <-> Project Tenant Data):** Authentication alone grants zero access to any project/board/task/comment. Every service/guard verifies `ProjectMember` membership and role (`OWNER` / `MEMBER`).
- **Trust Boundary 3 (API Process <-> PostgreSQL & Secrets):** Credentials/JWT secrets exist only in server `.env` (blocked from direct tool reads by `.agents/hooks/pre_tool_guard.py`).
- **External Dependencies:** None required at runtime beyond PostgreSQL (no third-party email/OAuth provider required for MVP).

---

## 3. Frontend Architecture (`apps/web/`)

- **Directory Structure:**
  - `src/app/` — `App.tsx`, `Router`, `QueryClientProvider`, `AuthProvider`, `RealtimeProvider` (Bonus), `ErrorBoundary`
  - `src/lib/` — `apiClient.ts` (Fetch wrapper, `credentials: 'include'`, `ApiError` normalization, single-flight 401 refresh), `queryKeys.ts`, `wsClient.ts`
  - `src/layouts/` — `PublicAuthLayout`, `AppShellLayout` (top navbar, project switcher, notification bell, user menu)
  - `src/components/` — Accessible Radix/shadcn UI primitives (`Dialog`, `DropdownMenu`, `Select`, `Badge`, `Skeleton`, `EmptyState`)
  - `src/features/` — `auth/`, `projects/`, `boards/`, `tasks/`, `comments/`, `notifications/` (`api.ts`, `hooks.ts`, `components/`)
  - `src/pages/` — `LoginPage`, `RegisterPage`, `ProjectsPage`, `ProjectSettingsPage`, `BoardPage`, `TaskModalRoute`, `NotFoundPage`
- **Routes & Auth Protection:**
  - Public: `/login`, `/register` (redirect to `/projects` if authenticated)
  - Protected (`RequireAuth`): `/` -> `/projects`, `/projects`, `/projects/:projectId`, `/projects/:projectId/boards/:boardId`, nested `/projects/:projectId/boards/:boardId/tasks/:taskId` (deep-linked modal over the board)
  - **Auth Hydration:** On boot, `AuthProvider` queries `GET /api/v1/auth/me` once (never trusts `localStorage` as auth proof), renders a neutral skeleton during hydration, and clears `queryClient` on logout/401 refresh failure.
- **Board / Task UI Behavior:**
  - **Optimistic updates** on task drag/keyboard move (`onMutate` snapshot -> rollback `onError` -> `onSettled` invalidate) and quick edits.
  - **Server-confirmed** mutations for project/column creation, deletions, member invites, and comment submissions.
  - **States:** Column/card skeletons on load; empty drop-zones on empty columns; distinct `403`/`404`/`500` error views + inline field validation errors.
  - **REST-First / WS-Ready:** UI components call only feature hooks (`useBoard`, `useMoveTask`). In Wave 3, `useBoardRealtime(boardId)` subscribes to Socket.IO events, deduplicates self-echoes, patches/invalidates TanStack Query keys, and reconciles on `reconnect`.

---

## 4. Backend Architecture (`apps/api/`)

- **4-Layer Modular Monolith (No Microservices):**
  - `src/db/` (`db-auth-agent`): Drizzle client, schema tables, migrations, seeds, `withTransaction` helper.
  - `src/auth/` (`db-auth-agent`): Password hashing (`scrypt`/`argon2`), JWT + rotating refresh token service, `/auth` routes, `authenticate`, `requireProjectMember`, `requireProjectRole`, `verifySocketAuth`.
  - `src/modules/{users,projects,boards,tasks,comments,notifications}/` (`backend-agent`):
    1. `*.routes.ts` — Route paths, auth/RBAC middleware, Zod `validate(...)`
    2. `*.controller.ts` — Maps validated request + `req.user` -> service -> `{ data, meta? }`
    3. `*.service.ts` — Business invariants, cross-entity project ownership checks, DB transactions, post-commit domain event emission (`domainEvents`)
    4. `*.repository.ts` — Drizzle queries (zero `req`/`res` awareness)
  - `src/middleware/` — `requestId`, `validate`, `notFoundHandler`, `errorHandler` (maps `AppError` / Zod errors to uniform envelope)
  - `src/realtime/` (`backend-agent`, Wave 3 Bonus) — Socket.IO gateway subscribing to `domainEvents`
  - `src/app.ts` & `src/server.ts` — `createApp()` exported separately from `listen()` for in-process Supertest integration testing and clean shutdown hooks.

---

## 5. Database Architecture (Conceptual Model)

*(UUID primary keys across all core entities; `created_at` & `updated_at` `TIMESTAMPTZ`.)*

| Entity | Purpose | Key Fields | Relationships & Cascades | Constraints & Indexes |
| :--- | :--- | :--- | :--- | :--- |
| **`User`** | Registered account | `id`, `email`, `name`, `password_hash`, `avatar_url?` | 1:N `ProjectMember`, `RefreshToken`, `Notification` | `UNIQUE(lower(email))` |
| **`RefreshToken`** | Revocable rotating refresh sessions | `id`, `user_id`, `token_hash`, `expires_at`, `revoked_at?`, `replaced_by_id?` | N:1 `User` (`ON DELETE CASCADE`) | `UNIQUE(token_hash)`, idx `(user_id)` |
| **`Project`** | Group workspace | `id`, `name`, `description?`, `owner_id` | N:1 `User` (`ON DELETE RESTRICT`); 1:N `ProjectMember`, `Board`, `Task` | idx `(owner_id)` |
| **`ProjectMember`** | Membership & project RBAC role | `project_id`, `user_id`, `role` (`OWNER`\|`MEMBER`), `joined_at` | Composite PK `(project_id, user_id)`; `ON DELETE CASCADE` on both FKs | `UNIQUE(project_id, user_id)`, idx `(user_id, project_id)` |
| **`Board`** | Project board (1 default board auto-created per project; supports multi-board) | `id`, `project_id`, `name`, `position` | N:1 `Project` (`ON DELETE CASCADE`); 1:N `BoardColumn` | idx `(project_id, position)` |
| **`BoardColumn`** | Kanban list/column (`To Do`, `In Progress`, `Done`, custom) | `id`, `board_id`, `project_id`, `title`, `position` | N:1 `Board` (`ON DELETE CASCADE`), `Project` (`ON DELETE CASCADE`); 1:N `Task` | idx `(board_id, position)` |
| **`Task`** | Task card | `id`, `project_id`, `column_id`, `title`, `description?`, `priority` (`LOW`\|`MEDIUM`\|`HIGH`), `due_date?`, `position`, `created_by` | N:1 `BoardColumn` (`ON DELETE CASCADE`), `Project` (`ON DELETE CASCADE`), `User` (`ON DELETE SET NULL`) | idx `(column_id, position)`, idx `(project_id)` |
| **`TaskAssignment`** | Task assignees (must be project members) | `task_id`, `user_id`, `assigned_by`, `assigned_at` | Composite PK `(task_id, user_id)`; `ON DELETE CASCADE` on `task_id`/`user_id` | idx `(user_id)` |
| **`Comment`** | Task discussion | `id`, `task_id`, `author_id`, `body` | N:1 `Task` (`ON DELETE CASCADE`), `User` (`ON DELETE SET NULL`) | `CHECK (length(trim(body)) > 0)`, idx `(task_id, created_at)` |
| **`Notification`** *(Bonus)* | User notification inbox | `id`, `recipient_id`, `project_id?`, `task_id?`, `type` (`TASK_ASSIGNED`\|`COMMENT_ADDED`\|`MEMBER_ADDED`), `payload` (`JSONB`), `read_at?` | N:1 `User` (`ON DELETE CASCADE`), `Project`/`Task` (`ON DELETE CASCADE`) | idx `(recipient_id, read_at, created_at DESC)` |

---

## 6. Authentication & Authorization Model (RBAC)

- **Registration & Login:** Normalized lowercase email, password min length + max length guard, hashed via `crypto.scrypt` (or `argon2` if verified on Node 26). Login returns generic `401 UNAUTHENTICATED` on bad email or password (no enumeration).
- **Session Lifecycle:** Access JWT (15m) + rotating DB Refresh Token (7d) in `HttpOnly`, `SameSite=Lax` cookies. Refresh endpoint rotates token, marks old token `revoked_at`, and revokes all user refresh tokens on reuse detection. Logout revokes refresh token and clears cookies.
- **Project-Scoped RBAC (No Global Admin):**
  - **`OWNER`:** Update/delete project, add/remove members, change member roles (guardrail: cannot remove/demote the last `OWNER`), manage boards/columns, full task/assignment/comment access.
  - **`MEMBER`:** View project/boards/columns/tasks/comments; create/edit/move tasks; assign project members; create/edit/delete **own** comments.
  - **Human Decision Item:** Confirm whether `MEMBER` can delete *only their own* tasks (`created_by === user.id` or `OWNER`) vs *any* task in the project. Recommended: `OWNER` or `task.created_by === user.id`.

---

## 7. Project / Board / Task / Comment Behavior Model

- Creating a **Project** atomically creates: (1) `Project`, (2) `ProjectMember(role: OWNER)`, (3) default `Board("Main Board")`, and (4) 3 default `BoardColumn`s (`To Do`, `In Progress`, `Done`).
- **Task Ordering:** Gap-indexed integer `position` (`1000, 2000, 3000...`). Moving a card executes in a DB transaction verifying `targetColumn.project_id === task.project_id`, computes midpoint or edge position, and rebalances column positions if gap `<= 1`.
- **Assignments:** Only active `ProjectMember`s of the task's project can be assigned. Removing a member from a project atomically cleans up their `TaskAssignment` rows in that project.
- **Comments:** Non-empty trimmed text; editable/deletable by comment `author_id` (and deletable by project `OWNER`).

---

## 8. Real-Time & Notification Strategy (Wave 3 Bonus)

- **MVP vs Bonus Phasing:** Core REST API + PostgreSQL persistence completes and passes QA first (Wave 1–2). Socket.IO + persistent Notifications layer cleanly on top in Wave 3.
- **Technology:** `socket.io` + `socket.io-client` sharing Express `http.Server`.
- **Auth & Rooms:** Handshake verifies `HttpOnly` cookie + `Origin`. Auto-joins `user:<userId>`. `board:join` verifies `ProjectMember` membership before `socket.join("board:<boardId>")`. Member removal emits `project:member_removed` and evicts sockets from affected rooms.
- **Events:** `task:created`, `task:updated`, `task:moved`, `task:deleted`, `column:created`, `column:updated`, `column:deleted`, `comment:created`, `comment:deleted`, `notification:new`, `project:member_removed`.
- **Reconnect:** Client re-joins active board room and invalidates TanStack Query board + notifications caches (no complex server replay log).

---

## 9. REST API Contract (`/api/v1`)

- **Success Envelope:** `{ "data": <T>, "meta"?: { "page": number, "limit": number, "total": number } }`
- **Error Envelope:** `{ "error": { "code": string, "message": string, "details"?: [{ "field": string, "message": string }], "requestId": string } }`

### Key Endpoint Specification
| Group | Method & Path | Auth / Authz | Request Body | Response / Key Errors |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET /api/v1/health` | Public | — | `200 { data: { status: "ok", db: "up" } }` |
| Auth | `POST /api/v1/auth/register` | Public | `{ name, email, password }` | `201 { data: { user } }` + cookies; `409 EMAIL_TAKEN`, `400/422 VALIDATION_ERROR` |
| Auth | `POST /api/v1/auth/login` | Public | `{ email, password }` | `200 { data: { user } }` + cookies; `401 INVALID_CREDENTIALS` |
| Auth | `POST /api/v1/auth/refresh` | Refresh cookie | — | `200 { data: { user } }` + rotated cookies; `401 UNAUTHENTICATED` |
| Auth | `POST /api/v1/auth/logout` | Cookie | — | `204`; revokes refresh token & clears cookies |
| Auth | `GET /api/v1/auth/me` | Authenticated | — | `200 { data: { user } }`; `401 UNAUTHENTICATED` |
| Users | `GET /api/v1/users/search?q=` | Authenticated | — | `200 { data: [{ id, name, email, avatarUrl }] }` |
| Projects | `GET /api/v1/projects` | Authenticated | — | `200 { data: ProjectSummary[] }` (member projects only) |
| Projects | `POST /api/v1/projects` | Authenticated | `{ name, description? }` | `201 { data: { project, defaultBoardId } }` |
| Projects | `GET /api/v1/projects/:projectId` | `ProjectMember` | — | `200 { data: { project, role, members, boards } }`; `403/404` |
| Projects | `PATCH/DELETE /api/v1/projects/:projectId` | `OWNER` | `{ name?, description? }` | `200` / `204`; `403 FORBIDDEN` |
| Members | `POST /api/v1/projects/:projectId/members` | `OWNER` | `{ email` or `userId, role? }` | `201 { data: Member }`; `404 USER_NOT_FOUND`, `409 ALREADY_MEMBER` |
| Members | `PATCH/DELETE /api/v1/projects/:projectId/members/:userId` | `OWNER` (or self-leave) | `{ role }` | `200`/`204`; `409 LAST_OWNER_PROTECTED` |
| Boards | `GET /api/v1/boards/:boardId` | `ProjectMember` | — | `200 { data: { board, columns: [{ ...col, tasks: [...] }] } }` |
| Boards | `POST /api/v1/projects/:projectId/boards` | `OWNER` | `{ name }` | `201 { data: Board }` |
| Columns | `POST /api/v1/boards/:boardId/columns` | `ProjectMember` (`OWNER`?) | `{ title }` | `201 { data: BoardColumn }` |
| Columns | `PATCH/DELETE /api/v1/columns/:columnId` | `ProjectMember` (`OWNER`?) | `{ title?, position? }` | `200`/`204`; `403/404` |
| Tasks | `POST /api/v1/columns/:columnId/tasks` | `ProjectMember` | `{ title, description?, priority?, dueDate? }` | `201 { data: Task }` |
| Tasks | `GET/PATCH/DELETE /api/v1/tasks/:taskId` | `ProjectMember` (delete: `OWNER`/creator) | `{ title?, description?, priority?, dueDate? }` | `200`/`204`; `403/404` |
| Tasks | `PATCH /api/v1/tasks/:taskId/move` | `ProjectMember` | `{ targetColumnId, position }` | `200 { data: Task }`; `400 CROSS_PROJECT_MOVE`, `403/404` |
| Assignees | `PUT /api/v1/tasks/:taskId/assignees` | `ProjectMember` | `{ userIds: string[] }` | `200 { data: { assignees } }`; `400 NON_MEMBER_ASSIGNEE` |
| Comments | `GET/POST /api/v1/tasks/:taskId/comments` | `ProjectMember` | `{ body }` | `200`/`201 { data: Comment }` |
| Comments | `PATCH/DELETE /api/v1/comments/:commentId` | Author (delete: Author or `OWNER`) | `{ body }` | `200`/`204`; `403 FORBIDDEN` |
| Notifs *(Bonus)* | `GET /api/v1/notifications` | Authenticated | — | `200 { data: Notification[], meta: { unreadCount } }` |
| Notifs *(Bonus)* | `PATCH /api/v1/notifications/:id/read` & `POST .../read-all` | Recipient (`recipient_id === req.user.id`) | — | `200` |

---

## 10. Git & Agent Development Strategy

- **Branches:** `main` (Human-gated release only), `integration` (shared QA/integration baseline), `agent/<role>/<task-id>-<slug>` (created inside `Workspace: "share"` git worktrees).
- **Clean-Diff Rule:** Specialists commit **only** their owned files + `.agent-ops/handoffs/HANDOFF-<task-id>.md`. Only `master` commits `.agent-ops/comms/messages.jsonl` and `.agent-ops/state/*.json` on `integration` (eliminates merge conflicts).
- **Contract Locking:** `packages/contracts/**` is frozen during implementation waves; changes use `.agent-ops/state/locks.json`.
- **Handoff & Review:** Specialist verifies locally (`verification-gate`) -> writes `HANDOFF-<task-id>.md` -> logs `HANDOFF` -> `reviewer-integrator-agent` inspects `git diff integration...<branch>` -> writes `REVIEW-<task-id>.md` -> only on `APPROVED` + `master` instruction merges `--no-ff` to `integration`.
- **Bug Loop:** `qa-test-agent` tests `integration` -> writes `QA-<task-id>.md` + logs `BUG` -> `master` routes fix to owning specialist -> reviewed -> merged -> `qa-test-agent` re-runs regression.

---

## 11. Proposed Agent Ownership Matrix & Dependency Graph

*(Pending Human Approval before updating `.agent-ops/state/ownership.json`.)*

### Ownership Matrix
- **`master`**: `.agent-ops/**`, root configs (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `tsconfig.base.json`, `.env.example`, `docker-compose.yml`), `packages/contracts/**`
- **`db-auth-agent`**: `apps/api/drizzle.config.ts`, `apps/api/src/db/**`, `apps/api/src/auth/**`
- **`backend-agent`**: `apps/api/src/modules/**`, `apps/api/src/middleware/**`, `apps/api/src/realtime/**`, `apps/api/src/lib/**`, `apps/api/src/app.ts`, `apps/api/src/server.ts`
- **`frontend-agent`**: `apps/web/**`
- **`qa-test-agent`**: `tests/**`, `.agent-ops/reports/QA-*.md` (never edits `apps/**` or `packages/**`)
- **`reviewer-integrator-agent`**: `.agent-ops/reports/REVIEW-*.md` (merges only on `APPROVED` + Master authorization)

### Dependency DAG
```text
Wave 0: Human Approval -> Master bootstraps monorepo, compose, root deps & packages/contracts v1
   │
   ▼
Wave 1: db-auth-agent (schema, migrations, seed, auth, RBAC) -> REVIEW -> integration
   │
   ├──────────────────────────┬──────────────────────────┐
   ▼                          ▼                          ▼
Wave 2: backend-agent     frontend-agent             qa-test-agent
(Core REST modules)       (UI against contracts)     (Test harness + Wave 1 Auth/RBAC/DB tests)
   │                          │                          │
   └──────────► REVIEW ──► integration ◄── REVIEW ───────┘
                              │
                              ▼
Wave 3: qa-test-agent (Core MVP E2E + IDOR Security Suite on integration) -> Bug Loop
                              │
                              ▼
Wave 3B (Bonus): backend-agent (Notifications + Socket.IO) + frontend-agent (WS bridge + Bell UI)
                              │
                              ▼
                  Final REVIEW + QA Suite on integration -> Human ESCALATION -> main
```

---

## 12. Testing Strategy

- **REQUIRED:**
  - Unit tests (`Vitest`): Zod schemas, RBAC helpers, card position math, frontend hooks/utils (`db-auth-agent`, `backend-agent`, `frontend-agent`).
  - Backend API + DB Integration (`Vitest` + `Supertest` against isolated `TEST_DATABASE_URL`, `TRUNCATE ... CASCADE` per test): all REST endpoints, migrations, cascades (`backend-agent` + `qa-test-agent`).
  - Auth / RBAC / IDOR Security Matrix (`qa-test-agent` in `tests/security/`): unauthenticated access, tampered/reused refresh tokens, cross-project reads/writes/moves/assignments, `MEMBER` vs `OWNER` boundaries, XSS payload persistence/rendering.
  - E2E Smoke & Core Flows (`Playwright`, Chromium only, `qa-test-agent` in `tests/e2e/`): signup/login/logout, project/board/column creation, task CRUD/drag-or-move/assign/reload persistence, comments, non-member denial.
- **REQUIRED IN WAVE 3 (if Bonus enabled):**
  - Multi-client Socket.IO auth & room-isolation tests (`tests/realtime/`, `qa-test-agent`): rejected unauthenticated handshake, zero cross-project broadcasts, live task/comment/notification delivery, eviction on member removal.
- **OPTIONAL:** Selective component tests (`Testing Library`) for high-interaction board/modal widgets.
- **OVERENGINEERING:** Visual screenshot SaaS, mutation testing, k6 load testing, cross-browser WebKit/Firefox matrices.
- **Testability Hooks Built Into Architecture:** `createApp()` separated from `listen()`, `GET /api/v1/health`, deterministic factory helpers, stable `error.code` strings, `COOKIE_SECURE=false` toggle for `http://localhost` E2E, semantic ARIA + `data-testid` attributes.

---

## 13. Security Model & Mitigations

| Threat / Area | Architectural Control | Human Gate? |
| :--- | :--- | :--- |
| Password Storage | `crypto.scrypt` (or `argon2` verified on Node 26) + per-user salt + `timingSafeEqual`; never serialized | Yes (ADR-003) |
| Token / Session Theft | `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies; DB-hashed rotating refresh tokens w/ reuse revocation | Yes (ADR-003) |
| IDOR / BOLA | Every resource endpoint & WS room join resolves parent `project_id` and verifies `ProjectMember` | Yes (ADR-003) |
| Cross-Project Injection | `moveTask` verifies `targetColumn.project_id === task.project_id`; `assignTask` verifies assignee is `ProjectMember` | Yes (ADR-004) |
| Input / SQL Injection | Zod validation on all inputs; Drizzle parameterized queries; no raw string SQL interpolation | Core policy |
| XSS | React JSX escaping (no `dangerouslySetInnerHTML`); `helmet` CSP; `HttpOnly` auth cookies | Core policy |
| CSRF | `SameSite=Lax` + strict CORS `origin` allowlist + custom header/double-submit CSRF check on mutations | Yes (ADR-003) |
| WebSocket Authz | `io.use` cookie + `Origin` check; DB membership check on `board:join`; forced disconnect/leave on member removal | Yes (ADR-005) |
| Secrets & Logging | `.env` gitignored & hook-protected; startup env validation; `pino` redacts `password`, `cookie`, `authorization`, `token` | Yes (ADR-003) |

---

## 14. MVP vs Bonus Scope Boundary

- **MVP (Must Pass Before Bonus):** User auth (`register/login/logout/refresh/me`), group projects, member management (`OWNER`/`MEMBER`), boards & columns, task cards (CRUD + move/reorder + priority/due date), task assignments, task comments, PostgreSQL persistence, full RBAC/IDOR + E2E verification.
- **Bonus (Wave 3):** Persistent in-app notifications (`TASK_ASSIGNED`, `COMMENT_ADDED`, `MEMBER_ADDED`) + Socket.IO real-time board/comment/notification push. Bonus work must **not** alter core REST contracts or block MVP sign-off.

---

## 15. Architecture Decision Records Summary

All 6 major ADRs are documented in `.agent-ops/decisions/`:
1. [ADR-001-tech-stack-and-monorepo.md](../decisions/ADR-001-tech-stack-and-monorepo.md) — `NEEDS HUMAN APPROVAL`
2. [ADR-002-database-and-orm.md](../decisions/ADR-002-database-and-orm.md) — `NEEDS HUMAN APPROVAL`
3. [ADR-003-auth-rbac-and-security.md](../decisions/ADR-003-auth-rbac-and-security.md) — `NEEDS HUMAN APPROVAL`
4. [ADR-004-domain-model-and-api-contract.md](../decisions/ADR-004-domain-model-and-api-contract.md) — `NEEDS HUMAN APPROVAL`
5. [ADR-005-realtime-and-mvp-scope.md](../decisions/ADR-005-realtime-and-mvp-scope.md) — `NEEDS HUMAN APPROVAL`
6. [ADR-006-agent-ownership-and-git-workflow.md](../decisions/ADR-006-agent-ownership-and-git-workflow.md) — `NEEDS HUMAN APPROVAL`

---

## 16. Risks and Mitigations

1. **Docker Daemon Currently Stopped (`docker_running=false`) & No Local `psql`:** PostgreSQL via Docker Compose requires starting Docker Desktop locally before Wave 1 (or switching ADR-002 to SQLite fallback if Human prefers zero-Docker).
2. **Node v26.13.1 Native Addon ABI Lag:** Mitigated by choosing pure-JS `pg` + Drizzle ORM (instead of Prisma) and Node built-in `crypto.scrypt` (or verifying `argon2` build in Wave 0).
3. **Parallel Branch `.agent-ops/` & Lockfile Merge Conflicts:** Mitigated by Master-only commits to `messages.jsonl`/`tasks.json` on `integration` and centralized Wave 0 dependency installation.
4. **Optimistic DnD vs Real-Time Broadcast Jitter:** Mitigated by `clientMutationId`/version echo deduplication and TanStack Query `onMutate` rollback + `onSettled` reconciliation.
5. **Cross-Origin Cookie Auth in Local Dev (`5173` -> `4000`):** Mitigated by Vite `/api` + `/socket.io` dev proxy (making browser requests same-origin during dev/E2E) + strict CORS allowlist in production.

---

## 17. Approval Status Checklist (`APPROVED` / `NEEDS HUMAN DECISION`)

| Decision ID | Topic | Status | Decision Needed From Human |
| :--- | :--- | :--- | :--- |
| `ADR-001` | Tech stack (`React/Vite` + `Express 5` + `TS` + `Zod`) & `pnpm` monorepo (`apps/api`, `apps/web`, `packages/contracts`, `tests`) | `NEEDS HUMAN DECISION` | Approve stack & monorepo layout |
| `ADR-002` | PostgreSQL 16 (Docker Compose) + Drizzle ORM vs SQLite fallback | `NEEDS HUMAN DECISION` | Confirm PostgreSQL via Docker (start Docker Desktop) or SQLite fallback |
| `ADR-003` | `HttpOnly` JWT + rotating DB refresh cookies + `crypto.scrypt`/`argon2` + `OWNER`/`MEMBER` RBAC (no global Admin) | `NEEDS HUMAN DECISION` | Approve auth/cookie/CSRF model & confirm `MEMBER` task-deletion rule (`OWNER` or creator vs any member) |
| `ADR-004` | Conceptual schema (`Project -> Board -> BoardColumn -> Task`), multi-assignee join table, gap-indexed integer ordering, `/api/v1` contract | `NEEDS HUMAN DECISION` | Approve data model & REST API contract (plus whether `MEMBER` can create/rename columns or `OWNER`-only) |
| `ADR-005` | Core REST MVP first (Wave 1–2), Socket.IO + Notifications as Wave 3 Bonus | `NEEDS HUMAN DECISION` | Approve phased MVP -> Bonus delivery |
| `ADR-006` | Proposed `.agent-ops/state/ownership.json` path map, Wave 0 centralized dependency install, Git/QA workflow | `NEEDS HUMAN DECISION` | Approve ownership matrix & authorize updating `ownership.json` + Wave 0 dependency install |
