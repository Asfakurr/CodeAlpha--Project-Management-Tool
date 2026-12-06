# HANDOFF — T-009: Phase 3 Wave 1 QA & Security Verification Suite

- **Task ID:** `T-009`
- **From:** `qa-test-agent`
- **To:** `master` (for `reviewer-integrator-agent` & live `integration` DB/Supertest execution)
- **Base Commit:** `3916801` (`integration`)
- **Branch:** `agent/qa/T-009-wave1-qa-security`

---

## Delivered Files (Strictly Owned Paths)

1. `tests/vitest.config.ts`
   - Includes `["db/**/*.test.ts", "api/**/*.test.ts", "security/**/*.test.ts", "realtime/**/*.test.ts"]`.
   - Sets `fileParallelism: false` so DB-backed test files run sequentially without colliding on `TRUNCATE`.
2. `tests/helpers/db.ts`
   - Resolves `process.env.TEST_DATABASE_URL` with fallback `"postgresql://apm:apm_dev_password@localhost:5433/apm_test"`.
   - Exports `ALL_DB_TABLES` (all 10 Wave 1 tables), `configureTestEnv(overrides?)`, `restoreTestEnv(snapshot)` (managing `DATABASE_URL`, `JWT_ACCESS_SECRET` >= 32 chars, `JWT_REFRESH_SECRET` >= 32 chars, `CORS_ORIGIN`, `COOKIE_SECURE="false"`), `getTestPgPool()`, `truncateAllTables()` (`TRUNCATE TABLE ... RESTART IDENTITY CASCADE`), `closeAllDbPools()` (closes both helper `pg.Pool` and `@apm/api`'s Drizzle pool via `closeDbPool()`), and re-exports `getDb`, `seedDatabase`, `DEFAULT_SEED_PASSWORD`.
3. `tests/db/schema-seed.test.ts` (5 test cases)
   - Verifies all 10 Wave 1 tables exist in `apm_test` (`information_schema.tables`).
   - Verifies `seedDatabase(getDb())` runs idempotently twice (exact same returned IDs; 3 users, 2 projects, 2 boards, 6 columns, 3 tasks, 3 project members, 4 task assignments, 2 comments).
   - Verifies PostgreSQL `users_email_lower_idx` (`23505`) rejects case-insensitive duplicate emails.
   - Verifies PostgreSQL `comments_body_not_empty_check` (`23514`) rejects empty (`""`) and whitespace-only (`"   "`, `" \t\n "`) comments.
   - Verifies deleting `Project Alpha` cascades to `project_members`, `boards`, `board_columns`, `tasks`, `task_assignments`, and `comments` while leaving `Project Beta` untouched.
4. `tests/api/auth.test.ts` (7 test cases, using `supertest(createApp())` against live `apm_test`)
   - `GET /api/v1/health` with live `DATABASE_URL` returns `200` `{ status: "ok", db: "up" }`.
   - `POST /api/v1/auth/register`: `201`, normalizes email lowercase, returns `AuthSessionData` (no `passwordHash`), sets `HttpOnly` `apm_access` (`Path=/`) & `apm_refresh` (`Path=/api/v1/auth`) + readable `apm_csrf`; rejects case-insensitive duplicate email (`409 CONFLICT`) and invalid payload (`400 VALIDATION_ERROR`).
   - `POST /api/v1/auth/login`: `200`, sets cookies; wrong password and nonexistent email return identical `401 INVALID_CREDENTIALS` message (no enumeration).
   - `GET /api/v1/auth/me`: `200` when authenticated; `401 UNAUTHENTICATED` on missing, tampered, and expired JWT cookies.
   - `POST /api/v1/auth/refresh`: `200` rotates refresh token (`old !== new`), marks old token `revoked_at` and `replaced_by_id` in `refresh_tokens`; replay of already-rotated refresh token returns `401 UNAUTHENTICATED`, revokes all active user tokens in DB, and causes subsequent use of the newer valid token to also return `401 UNAUTHENTICATED`.
   - `POST /api/v1/auth/logout`: asserts `204`, cleared cookies (`apm_access`, `apm_refresh`, `apm_csrf`), DB revocation (`revoked_at IS NOT NULL`), and subsequent `/me` + `/refresh` returning `401 UNAUTHENTICATED`.
   - CSRF & Origin checks: `POST /api/v1/auth/logout` and `/refresh` with valid cookies but missing or mismatched `x-csrf-token` -> `403 FORBIDDEN`; `POST /api/v1/auth/login` with disallowed `Origin: http://evil.example` -> `403 FORBIDDEN`.
5. `tests/security/rbac-idor.test.ts` (6 test cases against seeded `apm_test` via `seedDatabase`)
   - Unauthenticated/tampered requests rejected at `authenticate` (`401 UNAUTHENTICATED`).
   - Non-member `Carol` blocked (`403 FORBIDDEN`) from Project Alpha across `project`, `board`, `column`, `task`, and `comment` resources; `Carol` allowed (`OWNER`) on Project Beta while `Alice` & `Bob` are blocked (`403 FORBIDDEN`) on Project Beta.
   - Non-existent UUID returns `404 NOT_FOUND` and malformed UUID returns `400 VALIDATION_ERROR` across `requireProjectMember`, `requireTaskDeletePermission`, `requireCommentEditPermission`, and `requireCommentDeletePermission`.
   - `MEMBER` (`Bob`) allowed on `requireProjectMember` (`project`, `board`, `task`, `comment`) and blocked (`403 FORBIDDEN`) on `requireProjectRole("column", ["OWNER"])` & `requireProjectRole("project", ["OWNER"])`; `OWNER` (`Alice`) allowed on both.
   - Task deletion (`requireTaskDeletePermission`): `Bob` (`MEMBER`) blocked (`403 FORBIDDEN`) deleting `Alice`'s task, allowed deleting his own task; `Alice` (`OWNER`) allowed deleting `Bob`'s task; `Carol` blocked (`403 FORBIDDEN`).
   - Comment permissions (`requireCommentEditPermission`, `requireCommentDeletePermission`): `Bob` cannot edit or delete `Alice`'s comment (`403`), `Bob` can edit & delete his own comment, `Alice` (`OWNER`) can delete `Bob`'s comment, `Alice` cannot edit `Bob`'s comment (`403`).

---

## Defect / Contract Mismatch Flagged During QA Authoring (`BUG`)

- **`POST /api/v1/auth/logout` returns HTTP `200` instead of `204`:**
  - **Location:** `apps/api/src/auth/routes.ts:104` (`res.status(200).json({ data: { success: true } });`)
  - **Spec / Acceptance Criteria:** `.agent-ops/reports/PHASE-2-ARCHITECTURE-PROPOSAL.md:179` (`204; revokes refresh token & clears cookies`) and `T-009` acceptance criteria (`POST /api/v1/auth/logout: 204`).
  - **QA Boundary Compliance:** Per QA strict boundaries, production code in `apps/api/` was NOT modified and the `expect(logoutRes.status).toBe(204)` assertion in `tests/api/auth.test.ts` was NOT softened. Once merged to `integration`, `tests/api/auth.test.ts` will fail on that logout status-code assertion until `db-auth-agent` updates `apps/api/src/auth/routes.ts:104` to `res.status(204).send()` (or Master/Human approves a contract change).

---

## Boundary Compliance

- Modified/created ONLY owned files:
  - `tests/vitest.config.ts`
  - `tests/helpers/db.ts`
  - `tests/db/schema-seed.test.ts`
  - `tests/api/auth.test.ts`
  - `tests/security/rbac-idor.test.ts`
  - `.agent-ops/handoffs/HANDOFF-T-009.md`
- Did NOT modify `tests/package.json`, `apps/**`, `packages/**`, `pnpm-lock.yaml`, `.agent-ops/comms/messages.jsonl`, or `.agent-ops/state/*.json`.
- Did NOT run `pnpm install`, `log_message.py`, or `BypassSandbox: true`.

---

## Verification Executed & Observed Output

> **Worktree Sandbox Note:** Temporary read-only symlinks to `/Users/asfakur/CodeAlpha/apmTools` `node_modules` and `dist` directories were created inside a subshell with an `EXIT` `trap` cleanup and removed automatically before commit.

1. **`./node_modules/.bin/tsc -p tests/tsconfig.json --noEmit`**
   - **Exit code:** `0`
   - **Observed output:** Clean exit (`0` errors).
2. **`./node_modules/.bin/eslint tests/vitest.config.ts tests/helpers/db.ts tests/db/schema-seed.test.ts tests/api/auth.test.ts tests/security/rbac-idor.test.ts`**
   - **Exit code:** `0`
   - **Observed output:** Clean exit (`0` warnings/errors).
3. **`./node_modules/.bin/prettier --check tests/vitest.config.ts tests/helpers/db.ts tests/db/schema-seed.test.ts tests/api/auth.test.ts tests/security/rbac-idor.test.ts`**
   - **Exit code:** `0`
   - **Observed output:** `All matched files use Prettier code style!`
4. **`(cd tests && ../node_modules/.bin/vitest run)` (sandboxed worktree run)**
   - **Observed output:** Vitest collected all 4 files sequentially (`fileParallelism: false`) — `api/auth.test.ts` (7 tests), `security/rbac-idor.test.ts` (6 tests), `db/schema-seed.test.ts` (5 tests), `api/health.test.ts` (1 test) — 19 tests total. All 19 failed inside the sandbox due to network loopback restrictions (`Error: connect EPERM 127.0.0.1:5433` / `::1:5433` for `apm_test` Postgres, and `Error: connect EPERM 127.0.0.1:63251` for `supertest` loopback bind).
   - **Required on `integration` after review/merge:** Run `pnpm --filter @apm/tests test` against live `apm_test` PostgreSQL on `localhost:5433` (after `db:migrate` on `apm_test` and resolving the `POST /api/v1/auth/logout` `200` vs `204` defect).
