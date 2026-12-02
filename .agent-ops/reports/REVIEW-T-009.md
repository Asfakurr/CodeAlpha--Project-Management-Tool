# Code Review Report — T-009

- **Task ID:** `T-009`
- **Branch:** `agent/qa/T-009-wave1-qa-security` (`a18d712`)
- **Base:** `integration` (`3916801`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED`

## Checked Files

Diff inspected via `git diff integration...agent/qa/T-009-wave1-qa-security` (`3916801...a18d712`, 6 files):

1. `.agent-ops/handoffs/HANDOFF-T-009.md` (`A`)
2. `tests/vitest.config.ts` (`M`)
3. `tests/helpers/db.ts` (`A`)
4. `tests/db/schema-seed.test.ts` (`A`)
5. `tests/api/auth.test.ts` (`A`)
6. `tests/security/rbac-idor.test.ts` (`A`)

## Findings

### 1. Path-Ownership Compliance (`PASS`)
- Verified via `git diff --name-status integration...agent/qa/T-009-wave1-qa-security` against `.agent-ops/state/ownership.json`:
  - All 5 code/config files fall strictly inside `qa-test-agent` owned paths (`tests/**`), alongside `.agent-ops/handoffs/HANDOFF-T-009.md`.
  - Zero edits to `tests/package.json`, `apps/**`, `packages/**`, `pnpm-lock.yaml`, `.agent-ops/comms/`, or `.agent-ops/state/`.

### 2. Wave 1 Scope & Boundary Check (`PASS`)
- Zero Wave 2 domain endpoint tests (`/projects`, `/boards`, `/columns`, `/tasks`, `/comments` routes) or Wave 3 (`/notifications`, Socket.IO) tests are present.
- Suite tests only Wave 1 PostgreSQL schema/seed/constraints, `/api/v1/health` + `/api/v1/auth/*` + CSRF/Origin middleware, and Wave 1 DB-backed RBAC/IDOR middleware (`authenticate`, `requireProjectMember`, `requireProjectRole`, `requireTaskDeletePermission`, `requireCommentEditPermission`, `requireCommentDeletePermission`).

### 3. Coverage & Test Quality (`PASS`)
- **Vitest & DB Test Harness (`tests/vitest.config.ts`, `tests/helpers/db.ts`):**
  - `tests/vitest.config.ts` adds `db/**/*.test.ts` and sets `fileParallelism: false` so DB-backed test files execute sequentially without colliding on `TRUNCATE`.
  - `tests/helpers/db.ts` uses `TEST_DATABASE_URL` with fallback `postgresql://apm:apm_dev_password@localhost:5433/apm_test`, snapshots and restores managed `process.env` variables cleanly (`configureTestEnv` / `restoreTestEnv`), truncates all 10 Wave 1 tables via `TRUNCATE TABLE ... RESTART IDENTITY CASCADE`, and closes both its helper `pg.Pool` and `@apm/api`'s Drizzle pool (`closeDbPool()`).
- **Schema, Seed & Constraints (`tests/db/schema-seed.test.ts`, 5 tests):**
  - Verifies all 10 Wave 1 tables exist in `apm_test` (`information_schema.tables`).
  - Verifies `seedDatabase(getDb())` runs idempotently across repeated invocations (matching IDs and exact counts across `users`, `projects`, `boards`, `board_columns`, `tasks`, `project_members`, `task_assignments`, `comments`).
  - Verifies PostgreSQL `users_email_lower_idx` (`23505`) rejects case-insensitive duplicate emails and `comments_body_not_empty_check` (`23514`) rejects empty/whitespace-only bodies (`""`, `"   "`, `" \t\n "`).
  - Verifies deleting `Project Alpha` cascades to child rows while leaving `Project Beta` untouched.
- **Auth Lifecycle, Rotation, Reuse Detection & CSRF/Origin (`tests/api/auth.test.ts`, 7 tests):**
  - `GET /api/v1/health` (`200`, `{ status: "ok", db: "up" }`).
  - `POST /api/v1/auth/register` (`201`, lowercase email normalization, `AuthSessionDataSchema`, no `passwordHash` leakage, `HttpOnly` `apm_access`/`apm_refresh` paths `/` and `/api/v1/auth`, non-`HttpOnly` `apm_csrf` matching `session.csrfToken`, case-insensitive `409 CONFLICT`, invalid payload `400 VALIDATION_ERROR`).
  - `POST /api/v1/auth/login` (`200`, cookies, uniform `401 INVALID_CREDENTIALS` error message for wrong password and unknown email).
  - `GET /api/v1/auth/me` (`200` authenticated; `401 UNAUTHENTICATED` on missing, tampered, and expired JWT cookies).
  - `POST /api/v1/auth/refresh` (`200` rotation with `revoked_at` and `replaced_by_id` DB assertions; replay returns `401 UNAUTHENTICATED`, revokes all active user tokens in DB, and invalidates the newer valid token).
  - `POST /api/v1/auth/logout` (asserts `204`, cleared cookies, DB `revoked_at`, and subsequent `/me` + `/refresh` returning `401 UNAUTHENTICATED`).
  - CSRF & Origin checks: missing/mismatched `x-csrf-token` on `/logout` and `/refresh` (`403 FORBIDDEN`), and disallowed `Origin: http://evil.example` on `POST /api/v1/auth/login` (`403 FORBIDDEN`).
- **Flagged Contract Defect (`BUG` noted in `HANDOFF-T-009.md`):**
  - `HANDOFF-T-009.md` accurately reports that `apps/api/src/auth/routes.ts:104` currently returns HTTP `200` instead of `204` (`PHASE-2-ARCHITECTURE-PROPOSAL.md:179`). `qa-test-agent` properly preserved the `expect(logoutRes.status).toBe(204)` assertion without editing `apps/api/**` or weakening the test.
- **Real-DB RBAC & IDOR (`tests/security/rbac-idor.test.ts`, 6 tests):**
  - Rejects unauthenticated/tampered tokens at `authenticate` (`401 UNAUTHENTICATED`).
  - Blocks non-member `Carol` (`403 FORBIDDEN`) across all Project Alpha resource types (`project`, `board`, `column`, `task`, `comment`) and verifies Project Beta isolation.
  - Verifies `404 NOT_FOUND` for non-existent UUIDs and `400 VALIDATION_ERROR` for malformed UUIDs across all RBAC middlewares.
  - Verifies `MEMBER` (`Bob`) allowed on `requireProjectMember` vs blocked (`403`) on `requireProjectRole("column", ["OWNER"])` and `requireProjectRole("project", ["OWNER"])`, while `OWNER` (`Alice`) is allowed.
  - Verifies Human ADR-004 task deletion (`OWNER` or creator only) and comment edit (author-only) / delete (`OWNER` or author).

### 4. Code Quality Checks (`Prettier: PASS`, `ESLint: PASS`)
Observed command outputs on `git show agent/qa/T-009-wave1-qa-security:<file>` at commit `a18d712`:
- `tests/vitest.config.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `tests/helpers/db.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `tests/db/schema-seed.test.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `tests/api/auth.test.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `tests/security/rbac-idor.test.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`

## Post-Merge Integration Verification Note

Branch `agent/qa/T-009-wave1-qa-security` (`a18d712`) is `APPROVED` for merge into `integration` upon explicit `master` authorization. Note that in the live non-sandboxed `integration` verification run (`pnpm --filter @apm/tests test` against `apm_test` on `localhost:5433`), `tests/api/auth.test.ts` is expected to fail on `POST /api/v1/auth/logout` (`200` received vs `204` expected) until `apps/api/src/auth/routes.ts:104` is fixed in a follow-up `db-auth-agent` patch.
