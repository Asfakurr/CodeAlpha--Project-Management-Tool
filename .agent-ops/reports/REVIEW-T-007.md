# Code Review Report — T-007

- **Task ID:** `T-007`
- **Branch:** `agent/db-auth/T-007-wave1-db-auth` (`594388f`, re-reviewed from `531653f`)
- **Base:** `integration` (`7d7cee6`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED` (re-review of `531653f..594388f`: all 8 previously unformatted `.ts` files now pass `prettier --check` and `eslint`; all 13 `.ts` files pass Prettier + ESLint; path ownership, schema, security, and RBAC checks remain `PASS`)

## Checked Files

Diff inspected via `git diff integration...agent/db-auth/T-007-wave1-db-auth` (`7d7cee6...594388f`, 14 files) and `git diff 531653f..594388f` (9 files):

1. `.agent-ops/handoffs/HANDOFF-T-007.md` (updated in `594388f` with format-fix addendum)
2. `apps/api/src/db/client.ts`
3. `apps/api/src/db/schema.ts`
4. `apps/api/src/db/seed.ts`
5. `apps/api/src/auth/config.ts` (reformatted in `594388f`)
6. `apps/api/src/auth/password.ts` (reformatted in `594388f`)
7. `apps/api/src/auth/tokens.ts` (reformatted in `594388f`)
8. `apps/api/src/auth/csrf.ts` (reformatted in `594388f`)
9. `apps/api/src/auth/service.ts`
10. `apps/api/src/auth/rbac.ts` (reformatted in `594388f`)
11. `apps/api/src/auth/middleware.ts`
12. `apps/api/src/auth/routes.ts` (reformatted in `594388f`)
13. `apps/api/src/auth/index.ts` (reformatted in `594388f`)
14. `apps/api/src/auth/auth.test.ts` (reformatted in `594388f`)

## Findings

### 1. Re-Review Delta (`531653f..594388f`) (`PASS`)
- `git diff 531653f..594388f` modifies only whitespace/line-wrapping in the 8 flagged `.ts` files (`config.ts`, `csrf.ts`, `index.ts`, `password.ts`, `rbac.ts`, `routes.ts`, `tokens.ts`, `auth.test.ts`) and appends the format-fix addendum to `.agent-ops/handoffs/HANDOFF-T-007.md`.
- Zero behavioral, security, RBAC, schema, or contract alterations were introduced in `594388f`.

### 2. Path-Ownership Compliance (`PASS`)
- Verified via `git diff --name-only integration...agent/db-auth/T-007-wave1-db-auth` against `.agent-ops/state/ownership.json`:
  - All 13 application/test files fall strictly inside `db-auth-agent` owned paths (`apps/api/src/db/**`, `apps/api/src/auth/**`).
  - Only other changed file is `.agent-ops/handoffs/HANDOFF-T-007.md`.
  - Zero touches to `apps/web/**`, `apps/api/src/modules/**`, `apps/api/src/app.ts`, `apps/api/src/lib/**`, `package.json`, `pnpm-lock.yaml`, `.agent-ops/comms/`, or `.agent-ops/state/`.

### 3. Schema, Seed & ADR Alignment (`PASS` — `ADR-002`, `ADR-004`)
- `apps/api/src/db/schema.ts` implements all 3 PostgreSQL enums (`project_role`, `task_priority`, `notification_type`) matching `@apm/contracts` and all 10 tables (`users`, `refresh_tokens`, `projects`, `project_members`, `boards`, `board_columns`, `tasks`, `task_assignments`, `comments`, `notifications`) with UUID PKs, `TIMESTAMPTZ` columns, lowercase unique index `users_email_lower_idx`, FK cascade/restrict/set-null rules, `comments_body_not_empty_check`, and query indexes.
- `apps/api/src/db/client.ts` preserves existing Wave 0 exports and adds `DbInstance`, `DbTransaction`, `DbExecutor`, and `withTransaction`.
- `apps/api/src/db/seed.ts` idempotently seeds 3 users (`alice@apm.local`, `bob@apm.local`, `carol@apm.local`) with `scrypt`-hashed `DEFAULT_SEED_PASSWORD`, Project Alpha (`Alice` `OWNER`, `Bob` `MEMBER`), and isolated Project Beta (`Carol` `OWNER`), guarding direct CLI execution via `import.meta.url`.

### 4. Security & RBAC Audit (`PASS` — `ADR-003`, `ADR-004`)
- **Password Hashing (`apps/api/src/auth/password.ts`):** Uses `node:crypto` `scrypt` (`N=16384, r=8, p=1`, 64-byte key) with 16-byte `randomBytes` salt, `timingSafeEqual`, and `MAX_PASSWORD_LENGTH = 128` enforced in both `hashPassword` and `verifyPassword`.
- **Tokens & Cookies (`apps/api/src/auth/tokens.ts`, `config.ts`, `service.ts`):**
  - Validates non-empty `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (and `>= 32` chars in `production`).
  - Signs/verifies HS256 access JWT (`algorithms: ["HS256"]`, `typ: "access"`).
  - Sets `apm_access` (`httpOnly: true`, `sameSite: "lax"`, `path: "/"`), `apm_refresh` (`httpOnly: true`, `sameSite: "lax"`, `path: "/api/v1/auth"`), and `apm_csrf` (`httpOnly: false`, `sameSite: "lax"`, `path: "/"`), clearing with matching attributes.
  - Stores only SHA-256 hashes of opaque refresh tokens in `refresh_tokens`; `refreshSession` runs inside `withTransaction` with `.for("update")` row locking and reuse detection that revokes all active user refresh tokens on replay before throwing `401 UNAUTHENTICATED`.
- **CSRF (`apps/api/src/auth/csrf.ts`):** Enforces `Origin` allowlist (`CORS_ORIGIN`) on unsafe HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`) and `timingSafeEqual` comparison of `x-csrf-token` against `apm_csrf` cookie whenever `apm_access` or `apm_refresh` cookies are present.
- **Project-Scoped RBAC & IDOR (`apps/api/src/auth/rbac.ts`, `middleware.ts`, `routes.ts`):**
  - `parseUuidParam` validates UUIDs (`400 VALIDATION_ERROR`).
  - `resolveProjectIdForResource` resolves parent `projectId` server-side for `project`, `board`, `column`, `task`, and `comment` (`404 NOT_FOUND` when missing).
  - `requireProjectMember` / `requireProjectRole` enforce `projectMembers` membership and `OWNER` vs `MEMBER` role checks (`403 FORBIDDEN`).
  - `requireTaskDeletePermission` enforces `OWNER` or `task.createdBy === req.user.id` (handles `createdBy === null` safely).
  - `requireCommentEditPermission` enforces active membership and `comment.authorId === req.user.id`; `requireCommentDeletePermission` enforces `OWNER` or `comment.authorId === req.user.id`.
  - `verifySocketAuth` validates `Origin` (when present) against `CORS_ORIGIN` and verifies `apm_access` cookie JWT.
  - `toUserPublic` strips `passwordHash` on all user projections (`registerUser`, `loginUser`, `refreshSession`, `findUserById`, `getUserById`).

### 5. Code Quality Checks (`Prettier: PASS`, `ESLint: PASS`)
Observed command outputs on `git show agent/db-auth/T-007-wave1-db-auth:<file>` at commit `594388f`:
- **8 updated `.ts` files in `531653f..594388f`** (`pnpm exec prettier --check --stdin-filepath <file>` and `pnpm exec eslint --stdin --stdin-filename <file>`):
  - `apps/api/src/auth/config.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/csrf.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/index.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/password.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/rbac.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/routes.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/tokens.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/auth.test.ts`: `prettier_exit=0`, `eslint_exit=0`
- **Remaining 5 unchanged `.ts` files** (`pnpm exec prettier --check --stdin-filepath <file>` and `pnpm exec eslint --stdin --stdin-filename <file>`):
  - `apps/api/src/auth/middleware.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/auth/service.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/db/client.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/db/schema.ts`: `prettier_exit=0`, `eslint_exit=0`
  - `apps/api/src/db/seed.ts`: `prettier_exit=0`, `eslint_exit=0`

## Post-Merge Integration Verification Checklist

Branch `agent/db-auth/T-007-wave1-db-auth` (`594388f`) is `APPROVED` for merge into `integration` upon explicit `master` authorization. After integration, run:
1. `pnpm --filter @apm/api db:generate` & `db:migrate`
2. `pnpm --filter @apm/api typecheck`
3. `pnpm --filter @apm/api test`
4. `pnpm lint` & `pnpm format:check`


---

## Addendum: `T-007` CSRF Cookie Fix Review (`agent/db-auth/T-007-csrf-cookie-fix` @ `0c81fd0`)

- **Branch:** `agent/db-auth/T-007-csrf-cookie-fix` (`0c81fd0`)
- **Base:** `integration` (`f1c61b6`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED`

### Checked Files (`git diff --name-status integration...agent/db-auth/T-007-csrf-cookie-fix`)
1. `.agent-ops/handoffs/HANDOFF-T-007.md`
2. `apps/api/src/auth/config.ts`
3. `apps/api/src/auth/tokens.ts`
4. `apps/api/src/auth/auth.test.ts`

### Findings
1. **Path-Ownership Compliance (`PASS`):** Only the 3 files inside `db-auth-agent` owned paths (`apps/api/src/auth/**`) plus `.agent-ops/handoffs/HANDOFF-T-007.md` were modified. Zero out-of-scope edits.
2. **Security & Contract Verification (`PASS`):**
   - `signAccessToken`, `verifyAccessToken`, `getAccessCookieOptions`, `getRefreshCookieOptions`, and `setAuthCookies` in `apps/api/src/auth/tokens.ts` still strictly default to `getAuthConfig()` (`AuthConfig`), enforcing `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` validation (including `>= 32` chars in `production`).
   - `getCsrfCookieOptions`, `setCsrfCookie`, and `clearAuthCookies` now accept `CookieSettings = Pick<AuthConfig, "cookieSecure" | "jwtRefreshExpiresDays">` and default to `getCookieConfig()` (`apps/api/src/auth/config.ts`), decoupling `GET /api/v1/auth/csrf` and cookie clearing from JWT secret configuration while preserving `COOKIE_SECURE`, `JWT_REFRESH_EXPIRES_DAYS`, `CORS_ORIGIN`, `httpOnly`, `sameSite: "lax"`, and cookie `path` attributes (`/` and `/api/v1/auth`).
   - `apps/api/src/auth/auth.test.ts` adds coverage for `getCookieConfig({})` and `getCsrfCookieOptions()` / `setCsrfCookie()` / `clearAuthCookies()` without `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` set in `process.env`.
3. **Code Quality Checks (`Prettier: PASS`, `ESLint: PASS`):**
   - `git show "0c81fd0:apps/api/src/auth/config.ts" | pnpm exec prettier --check --stdin-filepath apps/api/src/auth/config.ts` -> `exit=0`
   - `git show "0c81fd0:apps/api/src/auth/config.ts" | pnpm exec eslint --stdin --stdin-filename apps/api/src/auth/config.ts` -> `exit=0`
   - `git show "0c81fd0:apps/api/src/auth/tokens.ts" | pnpm exec prettier --check --stdin-filepath apps/api/src/auth/tokens.ts` -> `exit=0`
   - `git show "0c81fd0:apps/api/src/auth/tokens.ts" | pnpm exec eslint --stdin --stdin-filename apps/api/src/auth/tokens.ts` -> `exit=0`
   - `git show "0c81fd0:apps/api/src/auth/auth.test.ts" | pnpm exec prettier --check --stdin-filepath apps/api/src/auth/auth.test.ts` -> `exit=0`
   - `git show "0c81fd0:apps/api/src/auth/auth.test.ts" | pnpm exec eslint --stdin --stdin-filename apps/api/src/auth/auth.test.ts` -> `exit=0`

### Post-Merge Integration Verification Checklist
Branch `agent/db-auth/T-007-csrf-cookie-fix` (`0c81fd0`) is `APPROVED` for merge into `integration` upon explicit `master` authorization. After integration, run:
1. `pnpm --filter @apm/api typecheck`
2. `pnpm --filter @apm/api exec vitest run src/auth/auth.test.ts src/app.test.ts`
3. `pnpm lint` & `pnpm format:check`


---

## Addendum: `T-007` Logout `204` Fix Review (`agent/db-auth/T-007-logout-204-fix` @ `2c18223`)

- **Branch:** `agent/db-auth/T-007-logout-204-fix` (`2c18223`)
- **Base:** `integration` (`29af12e`, merge-base `3916801`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED`

### Checked Files (`git diff --name-status integration...agent/db-auth/T-007-logout-204-fix`)
1. `.agent-ops/handoffs/HANDOFF-T-007.md`
2. `apps/api/src/auth/routes.ts`
3. `apps/api/src/auth/auth.test.ts`

### Findings
1. **Path-Ownership & Overlap Compliance (`PASS`):**
   - Verified via `git diff --name-status integration...agent/db-auth/T-007-logout-204-fix` against `.agent-ops/state/ownership.json`: only `apps/api/src/auth/routes.ts`, `apps/api/src/auth/auth.test.ts` (within `db-auth-agent` owned `apps/api/src/auth/**`), and `.agent-ops/handoffs/HANDOFF-T-007.md` were modified.
   - Verified via `git diff --name-only 3916801..integration` vs `git diff --name-only 3916801..agent/db-auth/T-007-logout-204-fix`: zero file overlap with `T-009` (`29af12e`, which modified `.agent-ops/handoffs/HANDOFF-T-009.md`, `tests/api/auth.test.ts`, `tests/db/schema-seed.test.ts`, `tests/helpers/db.ts`, `tests/security/rbac-idor.test.ts`, and `tests/vitest.config.ts`).
2. **Contract & Behavior Verification (`PASS`):**
   - `apps/api/src/auth/routes.ts` (`POST /logout` handler, lines 97-109) keeps `verifyOriginAndCsrf`, executes `await logoutSession(readRefreshCookie(req))`, calls `clearAuthCookies(res)`, and returns `res.status(204).send()` (replacing `res.status(200).json({ data: { success: true } })`).
   - `apps/api/src/auth/auth.test.ts` (lines 690-758) adds `describe("auth routes")` verifying `POST /api/v1/auth/logout` returns status `204`, calls `send(undefined)` without `json()`, and clears `apm_access`, `apm_refresh`, and `apm_csrf` cookies.
3. **Code Quality Checks (`Prettier: PASS`, `ESLint: PASS`):**
   - `git show "2c18223:apps/api/src/auth/routes.ts" | pnpm exec prettier --check --stdin-filepath apps/api/src/auth/routes.ts` -> `exit=0`
   - `git show "2c18223:apps/api/src/auth/routes.ts" | pnpm exec eslint --stdin --stdin-filename apps/api/src/auth/routes.ts` -> `exit=0`
   - `git show "2c18223:apps/api/src/auth/auth.test.ts" | pnpm exec prettier --check --stdin-filepath apps/api/src/auth/auth.test.ts` -> `exit=0`
   - `git show "2c18223:apps/api/src/auth/auth.test.ts" | pnpm exec eslint --stdin --stdin-filename apps/api/src/auth/auth.test.ts` -> `exit=0`

### Post-Merge Integration Verification Checklist
Branch `agent/db-auth/T-007-logout-204-fix` (`2c18223`) is `APPROVED` for merge into `integration` upon explicit `master` authorization. After integration, run:
1. `pnpm --filter @apm/api typecheck`
2. `pnpm --filter @apm/api exec vitest run src/auth/auth.test.ts src/app.test.ts`
3. `pnpm --filter @apm/tests test` (or `tests/api/auth.test.ts`)
4. `pnpm lint` & `pnpm format:check`


---

## Addendum: `T-007` Comment Check Fix Review (`0001_plain_red_skull.sql`)

- **Scope:** Working tree diff on `integration` (`apps/api/src/db/schema.ts`, `apps/api/src/db/migrations/0001_plain_red_skull.sql`, `apps/api/src/db/migrations/meta/`, `.agent-ops/handoffs/HANDOFF-T-007.md`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED`

### Findings
1. **Path-Ownership Compliance (`PASS`):**
   - All changed DB/migration files (`apps/api/src/db/schema.ts`, `apps/api/src/db/migrations/0001_plain_red_skull.sql`, `apps/api/src/db/migrations/meta/0001_snapshot.json`, `apps/api/src/db/migrations/meta/_journal.json`) fall strictly within `db-auth-agent` owned `apps/api/src/db/**` per `.agent-ops/state/ownership.json`, alongside `.agent-ops/handoffs/HANDOFF-T-007.md`.
2. **Schema & SQL Migration Verification (`PASS`):**
   - `apps/api/src/db/schema.ts` line 194 replaces `sql\`length(trim(${table.body})) > 0\`` with `sql\`${table.body} ~ '\\S'\`` on `comments_body_not_empty_check`.
   - `apps/api/src/db/migrations/0001_plain_red_skull.sql` drops and re-adds the constraint with `CHECK ("comments"."body" ~ '\S')`, rejecting all whitespace-only bodies (including `\t`, `\n`, `\r`).
   - `apps/api/src/db/migrations/meta/_journal.json` adds `idx: 1` (`0001_plain_red_skull`), and `diff -u` against `0000_snapshot.json` confirms `0001_snapshot.json` chains `prevId` cleanly with only `comments_body_not_empty_check` updated.
3. **Verification Commands:**
   - `pnpm exec eslint apps/api/src/db/schema.ts` -> `exit=0`.
   - `pnpm exec prettier --check apps/api/src/db/schema.ts` -> `exit=0` (`All matched files use Prettier code style!`).
   - `pnpm format:check` (`prettier --check .`) -> `exit=0` (`All matched files use Prettier code style!`). Note: running `prettier --check` with `0001_plain_red_skull.sql` explicitly on CLI exits `2` (`No parser could be inferred` for `.sql`).
   - `pnpm --filter @apm/api typecheck` -> `exit=0`.
