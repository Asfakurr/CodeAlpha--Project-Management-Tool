# Wave 1 Verification Report — Database, Migrations, Seed, Auth & RBAC

- **Phase:** `phase-3-wave-1-complete-awaiting-wave-2-approval`
- **Branch:** `integration`
- **Date:** 2026-12-02
- **Verified By:** `master` + `reviewer-integrator-agent` (`REVIEW-T-007.md`, `REVIEW-T-008.md`, `REVIEW-T-009.md`)

---

## 1. Deliverables Integrated on `integration`

- **`T-006` (`master`, `packages/contracts/`):** `src/auth.ts` (`ProjectRoleSchema`, `TaskPrioritySchema`, `NotificationTypeSchema`, `UserPublicSchema`, `RegisterRequestSchema`, `LoginRequestSchema`, `AuthSessionDataSchema`, `CsrfTokenResponseSchema`), `src/index.ts`, `src/index.test.ts`.
- **`T-007` (`db-auth-agent`, `apps/api/src/db/` & `apps/api/src/auth/`):**
  - `src/db/schema.ts`: 3 PostgreSQL enums (`project_role`, `task_priority`, `notification_type`), 10 tables (`users`, `refresh_tokens`, `projects`, `project_members`, `boards`, `board_columns`, `tasks`, `task_assignments`, `comments`, `notifications`), `users_email_lower_idx` unique index, `comments_body_not_empty_check` (`"comments"."body" ~ '\S'`), FKs & cascades.
  - `src/db/migrations/`: `0000_rainy_red_wolf.sql`, `0001_plain_red_skull.sql`, `meta/0000_snapshot.json`, `meta/0001_snapshot.json`, `meta/_journal.json`.
  - `src/db/client.ts` (`withTransaction`) & `src/db/seed.ts` (idempotent `seedDatabase`).
  - `src/auth/`: `config.ts` (`getAuthConfig`, `getCookieConfig`), `password.ts` (`scrypt` `N=16384,r=8,p=1` + `timingSafeEqual` + 128-char bound), `tokens.ts` (HS256 access JWT, SHA-256 refresh hashes, `HttpOnly` + `SameSite=Lax` cookies, CSRF cookie), `csrf.ts` (`verifyOriginAndCsrf`), `service.ts` (transactional refresh rotation + reuse revocation), `rbac.ts` (UUID check, server-side `resolveProjectIdForResource`, `OWNER`/`MEMBER` roles, `OWNER`-only column mutations, `OWNER`/creator-only task deletion, comment edit/delete guards), `middleware.ts` (`authenticate`, `verifySocketAuth`), `routes.ts` (`GET /csrf`, `POST /register`, `POST /login`, `POST /refresh`, `POST /logout` `204`, `GET /me`), `auth.test.ts`.
- **`T-008` (`backend-agent`, `apps/api/`):** `src/lib/env.ts`, `src/app.ts` (mounts `verifyOriginAndCsrf` + `/api/v1/auth` + live `checkDbHealth`), `src/server.ts` (graceful `closeDbPool`), `src/app.test.ts`.
- **`T-009` (`qa-test-agent`, `tests/`):** `tests/vitest.config.ts`, `tests/helpers/db.ts`, `tests/db/schema-seed.test.ts`, `tests/api/auth.test.ts`, `tests/security/rbac-idor.test.ts`.

---

## 2. Observed Verification Results

| Check | Command | Exit Code | Result |
| :--- | :--- | :--- | :--- |
| Migrations (`apm_dev`) | `DATABASE_URL=.../apm_dev pnpm --filter @apm/api db:migrate` | `0` | Applied `0000_rainy_red_wolf.sql` & `0001_plain_red_skull.sql` |
| Migrations (`apm_test`) | `DATABASE_URL=.../apm_test pnpm --filter @apm/api db:migrate` | `0` | Applied `0000_rainy_red_wolf.sql` & `0001_plain_red_skull.sql` |
| Build | `pnpm build` | `0` | `@apm/contracts`, `@apm/api`, `@apm/web` (`vite build` 263ms) |
| Typecheck | `pnpm typecheck` | `0` | All 4 workspaces (`contracts`, `api`, `web`, `tests`) passed |
| Lint | `pnpm lint` | `0` | `eslint .` passed (0 errors, 0 warnings) |
| Format | `pnpm format:check` | `0` | `prettier --check .` passed across all matched files |
| Unit & Live DB/Security Tests | `pnpm test` | `0` | **59/59 passed**: `@apm/contracts` (3/3), `@apm/api` (36/36), `@apm/web` (1/1), `@apm/tests` (19/19: `schema-seed` 5/5, `rbac-idor` 6/6, `auth` 7/7, `health` 1/1) |

---

## 3. Security, RBAC & Scope Verification

- **Password & Session Security:** `scrypt` per-user salt + `timingSafeEqual` + 128-char bound; `passwordHash` stripped in `toUserPublic`; `HttpOnly` + `SameSite=Lax` JWT/refresh cookies; SHA-256 refresh hashes; replay of rotated-out refresh token revokes all active user tokens (`401`); logout returns `204`, clears cookies, and revokes DB refresh token.
- **CSRF & Origin:** Disallowed `Origin` rejected (`403 FORBIDDEN`); missing/mismatched `x-csrf-token` on cookie-bearing `POST /auth/refresh` and `POST /auth/logout` rejected (`403 FORBIDDEN`).
- **RBAC & IDOR (`tests/security/rbac-idor.test.ts`):** Unauthenticated/tampered tokens (`401`), malformed UUIDs (`400`), nonexistent UUIDs (`404`), non-member `Carol` blocked (`403`) across `project`/`board`/`column`/`task`/`comment`, `MEMBER` `Bob` blocked (`403`) on `OWNER`-only column & project routes and on deleting `Alice`'s task, while creator `Bob` and `OWNER` `Alice` are allowed; comment edit restricted to author, comment delete allowed for author or `OWNER`.
- **Scope & Git Boundaries:** No Wave 2/3 feature routes or UI added; `main` untouched (`d2c6901`); all branch diffs verified against `.agent-ops/state/ownership.json`.
