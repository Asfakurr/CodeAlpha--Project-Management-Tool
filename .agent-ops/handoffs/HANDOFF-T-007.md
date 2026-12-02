# HANDOFF-T-007: Phase 3 Wave 1 — Drizzle Schema, Seed, Auth & Project-Scoped RBAC

- **Task ID:** `T-007`
- **Owner:** `db-auth-agent`
- **Base Commit:** `7d7cee6` (`integration`)
- **Branch:** `agent/db-auth/T-007-wave1-db-auth`
- **Status:** Ready for Master / Reviewer verification, integration merge, and `integration`-root `drizzle-kit generate` / `migrate` / `vitest` / `typecheck` / `lint` / `format:check`

---

## Delivered Files (Strictly Owned Paths)

### Database Layer (`apps/api/src/db/`)
1. `apps/api/src/db/schema.ts`
   - **Enums:** `projectRoleEnum` (`OWNER | MEMBER`), `taskPriorityEnum` (`LOW | MEDIUM | HIGH`), `notificationTypeEnum` (`TASK_ASSIGNED | COMMENT_ADDED | MEMBER_ADDED`).
   - **Tables (all UUID PKs with `defaultRandom()`, `TIMESTAMPTZ` timestamps):**
     - `users`: `id`, `name`, `email` (unique expression index `users_email_lower_idx` on `lower(email)`), `passwordHash`, `avatarUrl` (nullable), `createdAt`, `updatedAt`.
     - `refreshTokens`: `id`, `userId` (FK `users.id` cascade), `tokenHash` (unique), `expiresAt`, `revokedAt`, `replacedById`, `createdAt`; index `refresh_tokens_user_id_idx` on `userId`.
     - `projects`: `id`, `name`, `description`, `ownerId` (FK `users.id` restrict), `createdAt`, `updatedAt`; index `projects_owner_id_idx`.
     - `projectMembers`: composite PK `(projectId, userId)`, FKs to `projects.id` and `users.id` (cascade), `role` (`projectRoleEnum`, default `MEMBER`), `joinedAt`; index `project_members_user_project_idx`.
     - `boards`: `id`, `projectId` (FK `projects.id` cascade), `name`, `position` (default `1000`), `createdAt`, `updatedAt`; index `boards_project_position_idx`.
     - `boardColumns`: `id`, `boardId` (FK `boards.id` cascade), `projectId` (FK `projects.id` cascade), `title`, `position`, `createdAt`, `updatedAt`; index `board_columns_board_position_idx`.
     - `tasks`: `id`, `projectId` (FK `projects.id` cascade), `columnId` (FK `boardColumns.id` cascade), `title`, `description`, `priority` (`taskPriorityEnum`, default `MEDIUM`), `dueDate`, `position`, `createdBy` (FK `users.id` set null), `createdAt`, `updatedAt`; indexes `tasks_column_position_idx` and `tasks_project_id_idx`.
     - `taskAssignments`: composite PK `(taskId, userId)`, FKs to `tasks.id` and `users.id` (cascade), `assignedBy` (FK `users.id` set null), `assignedAt`; index `task_assignments_user_id_idx`.
     - `comments`: `id`, `taskId` (FK `tasks.id` cascade), `authorId` (FK `users.id` set null), `body`, `createdAt`, `updatedAt`; `CHECK` constraint `comments_body_not_empty_check` (`length(trim(body)) > 0`); index `comments_task_created_idx`.
     - `notifications`: `id`, `recipientId` (FK `users.id` cascade), `projectId` (FK `projects.id` cascade, nullable), `taskId` (FK `tasks.id` cascade, nullable), `type` (`notificationTypeEnum`), `payload` (`jsonb` default `{}`), `readAt`, `createdAt`; index `notifications_recipient_read_created_idx`.
   - Exports inferred `$inferSelect` / `$inferInsert` row types for Wave 2 services.
2. `apps/api/src/db/client.ts`
   - Preserves `DbHealthStatus`, `getDbPool()`, `getDb()`, `checkDbHealth()`, `closeDbPool()`.
   - Adds `DbInstance`, `DbTransaction`, `DbExecutor`, and `withTransaction<T>(fn)`.
3. `apps/api/src/db/seed.ts`
   - Exports idempotent `seedDatabase(db?: DbExecutor)` and `DEFAULT_SEED_PASSWORD` (`"Password123!"`).
   - Seeds 3 users (`alice@apm.local`, `bob@apm.local`, `carol@apm.local`), **Project Alpha** (`Alice` OWNER, `Bob` MEMBER, 1 default board `"Main Board"`, 3 columns `To Do` / `In Progress` / `Done`, 2 sample tasks with assignments and comments), and **Project Beta** (`Carol` OWNER, 1 default board, 3 columns, 1 sample task).
   - Guards CLI execution via `pathToFileURL(process.argv[1]).href === import.meta.url`.

### Auth & RBAC Layer (`apps/api/src/auth/`)
1. `apps/api/src/auth/config.ts` — `getAuthConfig(rawEnv?)` & `getCorsOrigins(rawEnv?)` validating `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (required non-empty; minimum 32 chars in `production`, throwing `AppError(500, INTERNAL_ERROR)`), `JWT_ACCESS_EXPIRES_IN` (`15m`), `JWT_REFRESH_EXPIRES_DAYS` (`7`), `COOKIE_SECURE`, and `CORS_ORIGIN`.
2. `apps/api/src/auth/password.ts` — `hashPassword` & `verifyPassword` using `node:crypto` `scrypt` (`N=16384, r=8, p=1`, 64-byte key, 16-byte random salt) + `timingSafeEqual`, enforcing `<= 128` char password bound.
3. `apps/api/src/auth/tokens.ts` — HS256 access JWT (`signAccessToken`, `verifyAccessToken`), opaque refresh token (`generateRefreshToken`, SHA-256 `hashRefreshToken`), CSRF token (`generateCsrfToken`), and cookie helpers (`apm_access`, `apm_refresh` with `path: "/api/v1/auth"`, `apm_csrf` with `httpOnly: false`).
4. `apps/api/src/auth/csrf.ts` — `verifyOriginAndCsrf` & `createVerifyOriginAndCsrf` checking `Origin` against `CORS_ORIGIN` on unsafe HTTP methods and verifying `x-csrf-token` against `req.cookies.apm_csrf` via `timingSafeEqual` whenever `apm_access` or `apm_refresh` cookies are present.
5. `apps/api/src/auth/service.ts` — `toUserPublic`, `registerUser`, `loginUser`, `refreshSession` (transactional rotation with `FOR UPDATE` row lock + reuse detection revoking all active tokens for that user), `logoutSession`, `findUserById`, `getUserById`.
6. `apps/api/src/auth/rbac.ts` — `parseUuidParam` (`400 VALIDATION_ERROR`), `resolveProjectIdForResource` (`404 NOT_FOUND`), pure policy helpers (`assertProjectRole`, `canDeleteTask`, `assertCanDeleteTask`, `canEditComment`, `assertCanEditComment`, `canDeleteComment`, `assertCanDeleteComment`), and Express middlewares (`requireProjectMember`, `requireProjectRole`, `requireTaskDeletePermission`, `requireCommentEditPermission`, `requireCommentDeletePermission`).
7. `apps/api/src/auth/middleware.ts` — Express `Request` module augmentation (`user?: AuthUser`, `projectContext?: ProjectContext`), `authenticate`, and `verifySocketAuth`.
8. `apps/api/src/auth/routes.ts` — `createAuthRouter()` mounting `GET /csrf`, `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me` using `@apm/contracts` schemas and `{ data }` envelopes.
9. `apps/api/src/auth/index.ts` — Clean barrel exporting all Wave 1 auth & RBAC APIs/types.
10. `apps/api/src/auth/auth.test.ts` — Unit tests covering `config`, `password`, `tokens`, `csrf`, `authenticate`, `verifySocketAuth`, and RBAC policies/middlewares (including `OWNER` vs creator vs non-creator `MEMBER` task deletion).

---

## Contract Notes for `backend-agent` (Wave 2)

1. **Mounting Auth Router & CSRF:**
   - Mount `createAuthRouter()` at `/api/v1/auth` in `apps/api/src/app.ts`.
   - Apply `verifyOriginAndCsrf` to state-changing API routes (or globally after `cookieParser()`).
2. **Protecting Project-Scoped Routes:**
   - Chain `authenticate` -> `requireProjectMember(resourceType, paramName?)` or `requireProjectRole(resourceType, ["OWNER"], paramName?)`.
   - `BoardColumn` mutations (`POST /boards/:boardId/columns`, `PATCH/DELETE /columns/:columnId`) and project/member management must use `requireProjectRole(..., ["OWNER"])`.
   - `DELETE /tasks/:taskId` must use `requireTaskDeletePermission("taskId")` (ADR-004: `OWNER` or `task.createdBy === req.user.id`).
   - `PATCH /comments/:commentId` must use `requireCommentEditPermission("commentId")`; `DELETE /comments/:commentId` must use `requireCommentDeletePermission("commentId")`.
   - After middleware runs, `req.user` (`{ id, email, name }`) and `req.projectContext` (`{ projectId, role }`) are populated.
3. **Database & Transactions:**
   - Import tables/types from `../db/schema.js` and `getDb` / `withTransaction` / `DbTransaction` from `../db/client.js`.

---

## Verification Executed & Observed Output

> **Worktree Environment Note:** Per task instructions, `node_modules` resides on the `integration` root rather than inside this isolated `Workspace: "share"` worktree, so `pnpm install` was not run and `drizzle-kit generate` / `migrate` / `vitest` / `tsc` / `eslint` / `prettier` must be run on `integration` after merging `agent/db-auth/T-007-wave1-db-auth`.

1. **Node v26.13.1 `stripTypeScriptTypes` + relative `.js` import check + `<=100` line-width check across all 15 owned `.ts` files:**
   - **Exit code:** `0`
   - **Observed output:**
     - `OK apps/api/drizzle.config.ts (11 lines, 0 rel imports)`
     - `OK apps/api/src/db/schema.ts (233 lines, 0 rel imports)`
     - `OK apps/api/src/db/client.ts (84 lines, 1 rel imports)`
     - `OK apps/api/src/db/client.test.ts (29 lines, 1 rel imports)`
     - `OK apps/api/src/db/seed.ts (394 lines, 3 rel imports)`
     - `OK apps/api/src/auth/config.ts (89 lines, 1 rel imports)`
     - `OK apps/api/src/auth/password.ts (125 lines, 1 rel imports)`
     - `OK apps/api/src/auth/tokens.ts (226 lines, 2 rel imports)`
     - `OK apps/api/src/auth/csrf.ts (89 lines, 3 rel imports)`
     - `OK apps/api/src/auth/service.ts (358 lines, 6 rel imports)`
     - `OK apps/api/src/auth/rbac.ts (430 lines, 4 rel imports)`
     - `OK apps/api/src/auth/middleware.ts (107 lines, 4 rel imports)`
     - `OK apps/api/src/auth/routes.ts (148 lines, 5 rel imports)`
     - `OK apps/api/src/auth/index.ts (56 lines, 8 rel imports)`
     - `OK apps/api/src/auth/auth.test.ts (634 lines, 8 rel imports)`
2. **Import usage & `let` binding check across all implemented files:**
   - **Exit code:** `0`
   - **Observed output:** `Import usage check complete.` (zero unused imports; only 3 `let` bindings, all mutated and read).
3. **Follow-up checks required on `integration` root after merge:**
   - `pnpm --filter @apm/api db:generate` (generates SQL migration + `meta/_journal.json`)
   - `pnpm --filter @apm/api db:migrate` (against PostgreSQL 16)
   - `pnpm --filter @apm/api typecheck`
   - `pnpm --filter @apm/api test`
   - `pnpm lint` and `pnpm format:check`

---

## Addendum: Format Fix (`REVIEW-T-007.md` `CHANGES_REQUESTED`)

Applied all 8 Prettier (`printWidth: 100`) line-wrapping adjustments in `apps/api/src/auth/` on branch `agent/db-auth/T-007-wave1-db-auth`:

1. `apps/api/src/auth/config.ts`: Collapsed `parseSecret` signature onto 1 line (`88` chars).
2. `apps/api/src/auth/csrf.ts`: Collapsed `hasRefreshCookie` expression onto 1 line (`100` chars).
3. `apps/api/src/auth/index.ts`: Collapsed `./middleware.js` re-export onto 1 line (`96` chars).
4. `apps/api/src/auth/password.ts`: Collapsed `verifyPassword` header validation `if` onto 1 line (`97` chars).
5. `apps/api/src/auth/rbac.ts`: Collapsed `../db/schema.js` import (`100` chars) and `canDeleteComment` return expression (`100` chars) onto 1 line each.
6. `apps/api/src/auth/routes.ts`: Collapsed `./service.js` import (`100` chars) and `router.get("/me", ...)` signature (`98` chars) onto 1 line, re-indenting the handler body inside `router.get(...)`.
7. `apps/api/src/auth/tokens.ts`: Collapsed `verifyAccessToken` signature onto 1 line (`98` chars).
8. `apps/api/src/auth/auth.test.ts`: Wrapped `requireProjectRole("column", ["OWNER"], "columnId", dbMemberRole)` across multiple lines before `(memberRoleReq, {} as Response, nextMemberRole)`.

### Addendum Verification Output

- **Node v26.13.1 `stripTypeScriptTypes(..., { mode: "strip" })` + `<= 100` char line-width check across all 8 modified `.ts` files:**
  - **Exit code:** `0`
  - **Observed output:**
    - `OK apps/api/src/auth/config.ts (85 lines, maxLen=100)`
    - `OK apps/api/src/auth/csrf.ts (88 lines, maxLen=100)`
    - `OK apps/api/src/auth/index.ts (52 lines, maxLen=96)`
    - `OK apps/api/src/auth/password.ts (118 lines, maxLen=99)`
    - `OK apps/api/src/auth/rbac.ts (421 lines, maxLen=100)`
    - `OK apps/api/src/auth/routes.ts (138 lines, maxLen=100)`
    - `OK apps/api/src/auth/tokens.ts (223 lines, maxLen=98)`
    - `OK apps/api/src/auth/auth.test.ts (635 lines, maxLen=100)`
- **Note:** `node_modules` / `prettier` is not installed in this isolated worktree, so `prettier --check` / `pnpm format:check` must be verified on the `integration` root (or via `git show`).
