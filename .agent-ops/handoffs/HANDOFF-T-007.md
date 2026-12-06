# HANDOFF-T-007: Phase 3 Wave 1 — Drizzle Schema, Seed, Auth & Project-Scoped RBAC

- **Task ID:** `T-007`
- **Owner:** `db-auth-agent`
- **Base Commit:** `7d7cee6` (`integration`)
- **Branch:** `agent/db-auth/T-007-wave1-db-auth`
- **Status:** Verified (`T-007` + `T-007B` + `T-007C` — `build`, `typecheck`, `vitest`, `lint`, and `format:check` all exited `0`)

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

---

## Addendum: `T-007B` — Drizzle Migrations & Verification on `integration` Root

- **Branch:** `integration` (merged `594388f`)
- **Generated Migration Files (`apps/api/src/db/migrations/`):**
  1. `apps/api/src/db/migrations/0000_rainy_red_wolf.sql` (`8819` bytes, 132 lines — 3 enums, 10 tables, all FKs, indexes, `comments_body_not_empty_check`, and `users_email_lower_idx`)
  2. `apps/api/src/db/migrations/meta/0000_snapshot.json` (`28247` bytes)
  3. `apps/api/src/db/migrations/meta/_journal.json` (`208` bytes)

### Exact Command Outputs Observed on `integration`

1. **`pnpm --filter @apm/api db:generate`**
   - **Exit code:** `0`
   - **Observed output:**
     ```text
     $ drizzle-kit generate
     No config path provided, using default 'drizzle.config.ts'
     Reading config file '/Users/asfakur/CodeAlpha/apmTools/apps/api/drizzle.config.ts'
     10 tables
     board_columns 7 columns 1 indexes 2 fks
     boards 6 columns 1 indexes 1 fks
     comments 6 columns 1 indexes 2 fks
     notifications 8 columns 1 indexes 3 fks
     project_members 4 columns 1 indexes 2 fks
     projects 6 columns 1 indexes 1 fks
     refresh_tokens 7 columns 1 indexes 1 fks
     task_assignments 4 columns 1 indexes 3 fks
     tasks 11 columns 2 indexes 3 fks
     users 7 columns 1 indexes 0 fks

     [✓] Your SQL migration file ➜ src/db/migrations/0000_rainy_red_wolf.sql 🚀
     ```

2. **`pnpm --filter @apm/api typecheck`**
   - **Exit code:** `2` (failed — 11 errors across 3 files)
   - **Observed output:**
     ```text
     $ tsc -p tsconfig.json --noEmit
     src/auth/middleware.ts:8:16 - error TS2664: Invalid module name in augmentation, module 'express-serve-static-core' cannot be found.
     src/auth/middleware.ts:59:9 - error TS2339: Property 'user' does not exist on type 'Request<ParamsDictionary, any, any, ParsedQs, Record<string, any>>'.
     src/auth/rbac.ts:33:12 - error TS2339: Property 'user' does not exist on type 'Request<...>'
     src/auth/rbac.ts:40:14 - error TS2339: Property 'user' does not exist on type 'Request<...>'
     src/auth/rbac.ts:265:11 - error TS2339: Property 'projectContext' does not exist on type 'Request<...>'
     src/auth/rbac.ts:292:11 - error TS2339: Property 'projectContext' does not exist on type 'Request<...>'
     src/auth/rbac.ts:333:11 - error TS2339: Property 'projectContext' does not exist on type 'Request<...>'
     src/auth/rbac.ts:372:11 - error TS2339: Property 'projectContext' does not exist on type 'Request<...>'
     src/auth/rbac.ts:414:11 - error TS2339: Property 'projectContext' does not exist on type 'Request<...>'
     src/auth/routes.ts:113:16 - error TS2339: Property 'user' does not exist on type 'Request<...>'
     src/auth/routes.ts:121:43 - error TS2339: Property 'user' does not exist on type 'Request<...>'
     Found 11 errors in 3 files.
     ```
   - **Root cause note (not edited due to `T-007B` file-scope restriction):** Under pnpm's strict `node_modules` layout, `express-serve-static-core` is a transitive dependency not directly listed in `apps/api/package.json`, so `declare module "express-serve-static-core"` in `apps/api/src/auth/middleware.ts:8` fails to resolve. Augmenting `declare global { namespace Express { interface Request { ... } } }` or `declare module "express"` resolves cleanly against `@types/express`.

3. **`pnpm --filter @apm/api exec vitest run src/db/client.test.ts src/auth/auth.test.ts`**
   - **Exit code:** `0`
   - **Observed output:**
     ```text
     ✓ src/db/client.test.ts (2 tests) 5ms
     ✓ src/auth/auth.test.ts (23 tests) 208ms
     Test Files  2 passed (2)
          Tests  25 passed (25)
     ```

4. **`pnpm lint`**
   - **Exit code:** `0`
   - **Observed output:**
     ```text
     $ eslint .
     ```

5. **`pnpm format:check`**
   - **Exit code:** `1`
   - **Observed output:**
     ```text
     $ prettier --check .
     Checking formatting...
     [warn] apps/api/src/db/migrations/meta/_journal.json
     [warn] apps/api/src/db/migrations/meta/0000_snapshot.json
     [warn] Code style issues found in 2 files. Run Prettier with --write to fix.
     ```
   - **Note:** All `.ts` files and `apps/api/src/db/migrations/0000_rainy_red_wolf.sql` passed Prettier. Only the two Drizzle-generated metadata JSON files in `apps/api/src/db/migrations/meta/` were flagged because `.prettierignore` currently does not ignore `apps/api/src/db/migrations/meta` (or `apps/api/src/db/migrations`).

---

## Addendum: `T-007C` — Express `Request` Type Augmentation Fix & Full Verification

- **Files Modified:**
  - `apps/api/src/auth/middleware.ts` (lines 8–16): Replaced `declare module "express-serve-static-core"` with `declare global { // eslint-disable-next-line @typescript-eslint/no-namespace\n namespace Express { interface Request { user?: AuthUser; projectContext?: ProjectContext; } } }`.
  - `.prettierignore` (updated by `master` to ignore `apps/api/src/db/migrations/meta`).

### Exact Command Chain & Observed Outputs (`exit code 0`)

Command run inside sandbox:
```bash
pnpm --filter @apm/api build && pnpm --filter @apm/api typecheck && pnpm --filter @apm/api exec vitest run src/db/client.test.ts src/auth/auth.test.ts && pnpm lint && pnpm format:check
```

- **Overall Exit Code:** `0`
- **Observed Output:**
  1. **`pnpm --filter @apm/api build` (`tsc -p tsconfig.json`):** exited `0` (clean emit, 0 errors).
  2. **`pnpm --filter @apm/api typecheck` (`tsc -p tsconfig.json --noEmit`):** exited `0` (0 errors).
  3. **`pnpm --filter @apm/api exec vitest run src/db/client.test.ts src/auth/auth.test.ts`:**
     ```text
     ✓ src/db/client.test.ts (2 tests) 5ms
     ✓ src/auth/auth.test.ts (23 tests) 195ms

     Test Files  2 passed (2)
          Tests  25 passed (25)
     ```
  4. **`pnpm lint` (`eslint .`):** exited `0` (0 warnings/errors).
  5. **`pnpm format:check` (`prettier --check .`):**
     ```text
     Checking formatting...
     All matched files use Prettier code style!
     ```

---

## Addendum: `T-007` Bug Fix — Decouple CSRF/Cookie Config from JWT Secrets

- **Branch:** `agent/db-auth/T-007-csrf-cookie-fix` (branched from `integration` at `f1c61b6`)
- **Root Cause:** `GET /api/v1/auth/csrf` called `setCsrfCookie(res, csrfToken)` -> `getCsrfCookieOptions()`, which defaulted `config = getAuthConfig()` and threw `500 INTERNAL_ERROR` when `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` were unset.
- **Files Modified:**
  1. `apps/api/src/auth/config.ts`: Exported `CookieConfig` (`{ cookieSecure, jwtRefreshExpiresDays, corsOrigins }`) and `getCookieConfig(rawEnv = process.env): CookieConfig` without requiring JWT secrets; updated `AuthConfig extends CookieConfig` and reused `getCookieConfig(rawEnv)` inside `getAuthConfig()`.
  2. `apps/api/src/auth/tokens.ts`: Added internal `CookieSettings = Pick<AuthConfig, "cookieSecure" | "jwtRefreshExpiresDays">` and `buildCookieOptions(...)` helper; updated `getCsrfCookieOptions`, `setCsrfCookie`, and `clearAuthCookies` to accept `CookieSettings` and default to `getCookieConfig()`, while keeping `getAccessCookieOptions`, `getRefreshCookieOptions`, `setAuthCookies`, `signAccessToken`, and `verifyAccessToken` requiring full `getAuthConfig()`.
  3. `apps/api/src/auth/auth.test.ts`: Added unit tests verifying `getCookieConfig({})` and `getCsrfCookieOptions()` / `setCsrfCookie()` / `clearAuthCookies()` succeed without `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` set.

### Verification Output (`agent/db-auth/T-007-csrf-cookie-fix`)

- **Environment Note:** `node_modules` is not present in this isolated worktree (`tsc`, `eslint`, `prettier`, and `vitest` binaries were unavailable in `$PATH`).
- **Node v26.13.1 `stripTypeScriptTypes` + `node --input-type=module --check` + `<= 100` char line-width check:**
  - **Exit code:** `0`
  - **Observed output:**
    - `OK apps/api/src/auth/config.ts (97 lines, maxLen=100)`
    - `OK apps/api/src/auth/tokens.ts (213 lines, maxLen=99)`
    - `OK apps/api/src/auth/auth.test.ts (688 lines, maxLen=100)`
- **Follow-up on `integration` after merge:** Run `pnpm --filter @apm/api typecheck`, `pnpm --filter @apm/api exec vitest run src/auth/auth.test.ts src/app.test.ts`, `pnpm lint`, and `pnpm format:check`.

---

## Addendum: `T-007` Bug Fix — `POST /api/v1/auth/logout` `204 No Content`

- **Branch:** `agent/db-auth/T-007-logout-204-fix` (branched from `integration` at `3916801`)
- **Root Cause:** `apps/api/src/auth/routes.ts:104` returned `res.status(200).json({ data: { success: true } })` instead of `204 No Content` as specified in `.agent-ops/reports/PHASE-2-ARCHITECTURE-PROPOSAL.md:179`.
- **Files Modified:**
  1. `apps/api/src/auth/routes.ts`: Updated `POST /logout` handler to call `res.status(204).send()` after `await logoutSession(readRefreshCookie(req))` and `clearAuthCookies(res)`.
  2. `apps/api/src/auth/auth.test.ts`: Added `auth routes` unit test verifying `POST /api/v1/auth/logout` returns status `204` with no body and clears `apm_access`, `apm_refresh`, and `apm_csrf` cookies.

### Verification Output (`agent/db-auth/T-007-logout-204-fix`)

Ran via temporary symlinks to `integration` `node_modules` / `packages/contracts/dist` (cleaned up on `EXIT` via `trap`; no symlinks committed):

1. **`./apps/api/node_modules/.bin/tsc -p apps/api/tsconfig.json --noEmit`:** exited `0` (0 errors).
2. **`(cd apps/api && ./node_modules/.bin/vitest run src/auth/auth.test.ts src/db/client.test.ts)`:** exited `0`
   - `src/db/client.test.ts (2 tests)` passed
   - `src/auth/auth.test.ts (26 tests)` passed (`28/28` total)
   - Note: `src/app.test.ts` (Supertest HTTP socket tests) was not run in this sandboxed worktree (`connect EPERM 127.0.0.1` inside sandbox).
3. **`./node_modules/.bin/eslint apps/api/src/auth/routes.ts apps/api/src/auth/auth.test.ts`:** exited `0` (0 errors/warnings).
4. **`./node_modules/.bin/prettier --check apps/api/src/auth/routes.ts apps/api/src/auth/auth.test.ts .agent-ops/handoffs/HANDOFF-T-007.md`:** exited `0` (`All matched files use Prettier code style!`).

---

## Addendum: `T-007` Bug Fix — `comments_body_not_empty_check` Whitespace Regex (`\S`)

- **Root Cause:** PostgreSQL `trim(body)` only strips ASCII space (`' '`) by default, allowing strings containing only tabs/newlines (e.g. `" \t\n "`) to satisfy `length(trim(body)) > 0`.
- **Files Modified / Generated:**
  1. `apps/api/src/db/schema.ts`: Replaced `sql\`length(trim(${table.body})) > 0\`` with `sql\`${table.body} ~ '\\S'\`` on `comments_body_not_empty_check`.
  2. `apps/api/src/db/migrations/0001_plain_red_skull.sql`: Generated via `pnpm --filter @apm/api db:generate` (`ALTER TABLE "comments" DROP CONSTRAINT "comments_body_not_empty_check";` followed by `ALTER TABLE "comments" ADD CONSTRAINT "comments_body_not_empty_check" CHECK ("comments"."body" ~ '\S');`).
  3. `apps/api/src/db/migrations/meta/0001_snapshot.json` and `apps/api/src/db/migrations/meta/_journal.json` (generated by `drizzle-kit generate`).

### Verification Output

1. **`pnpm --filter @apm/api db:generate`:** exited `0` (`[✓] Your SQL migration file ➜ src/db/migrations/0001_plain_red_skull.sql 🚀`).
2. **`pnpm --filter @apm/api build`:** exited `0` (`tsc -p tsconfig.json`).
3. **`pnpm --filter @apm/api typecheck`:** exited `0` (`tsc -p tsconfig.json --noEmit`).
4. **`pnpm lint`:** exited `0` (`eslint .`).
5. **`pnpm format:check`:** exited `0` (`All matched files use Prettier code style!`).
