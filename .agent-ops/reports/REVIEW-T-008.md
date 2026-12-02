# Code Review Report — T-008

- **Task ID:** `T-008`
- **Branch:** `agent/backend/T-008-wave1-app-wiring` (`65b0f84`)
- **Base:** `integration` (`6089895`)
- **Reviewer:** `reviewer-integrator-agent`
- **Verdict:** `APPROVED`

## Checked Files

Diff inspected via `git diff integration...agent/backend/T-008-wave1-app-wiring` (`6089895...65b0f84`, 5 files):

1. `.agent-ops/handoffs/HANDOFF-T-008.md` (`A`)
2. `apps/api/src/lib/env.ts` (`M`)
3. `apps/api/src/app.ts` (`M`)
4. `apps/api/src/server.ts` (`M`)
5. `apps/api/src/app.test.ts` (`M`)

## Findings

### 1. Path-Ownership Compliance (`PASS`)
- Verified via `git diff --name-status integration...agent/backend/T-008-wave1-app-wiring` against `.agent-ops/state/ownership.json`:
  - Modified application files (`apps/api/src/lib/env.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`) fall strictly within `backend-agent` owned paths (`apps/api/src/lib/**`, `apps/api/src/app.ts`, `apps/api/src/server.ts`).
  - `apps/api/src/app.test.ts` and `.agent-ops/handoffs/HANDOFF-T-008.md` are explicitly scoped to `T-008`.
  - Zero edits to `apps/api/src/db/**`, `apps/api/src/auth/**`, `apps/web/**`, `packages/contracts/**`, `package.json`, `pnpm-lock.yaml`, `.agent-ops/comms/`, or `.agent-ops/state/`.

### 2. Wave 1 Scope & Boundary Check (`PASS`)
- `apps/api/src/app.ts` mounts only `GET /api/v1/health` and `/api/v1/auth` (`createAuthRouter()`).
- Zero Wave 2 domain routes (`/projects`, `/boards`, `/columns`, `/tasks`, `/comments`) or Wave 3 (`/notifications`, Socket.IO) endpoints/transports are present.

### 3. Security & Wiring Quality (`PASS`)
- **Middleware Ordering & CSRF/Origin Protection (`apps/api/src/app.ts`):**
  - `app.use("/api/v1", verifyOriginAndCsrf)` is mounted directly after `app.use(cookieParser())`, ensuring `req.cookies` (`apm_access`, `apm_refresh`, `apm_csrf`) is populated before CSRF/Origin verification.
  - Because `verifyOriginAndCsrf` validates `Origin` on unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) and only enforces the double-submit `x-csrf-token` header check when `apm_access` or `apm_refresh` cookies are present, unauthenticated `POST /api/v1/auth/login` and `/register` work from allowed origins while authenticated mutations and cookie-bearing `/refresh`/`/logout` requests remain CSRF-protected.
  - `/api/v1/auth` is mounted via `createAuthRouter()` before `notFoundHandler` and `errorHandler`.
- **Health Check & Unset `DATABASE_URL` Safety (`apps/api/src/app.ts`):**
  - `createApp(deps)` defaults `resolveDbHealth` to `checkDbHealth` from `./db/client.js`, which returns `"unconfigured"` without opening a `pg.Pool` when `DATABASE_URL` is unset or empty.
- **Environment Validation (`apps/api/src/lib/env.ts`):**
  - Extends `envSchema` with optional `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN` (default `"15m"`), `JWT_REFRESH_EXPIRES_DAYS` (coerced integer `>= 1`, default `7`), and `COOKIE_SECURE` (`"true" | "false"`, default `"false"`).
  - Normalizes empty strings (`""`) to `undefined` via `emptyToUndefined` for `DATABASE_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.
- **Graceful Shutdown (`apps/api/src/server.ts`):**
  - Awaits `closeDbPool()` inside `server.close(...)` with error handling and `exitCode = 1` propagation before calling `process.exit(exitCode)`, guarded against duplicate signals via `isShuttingDown`.
- **Tests (`apps/api/src/app.test.ts`):**
  - Retains Wave 0 health/404/env tests and adds coverage for empty-string env normalization, `GET /api/v1/auth/me` (`401 UNAUTHENTICATED`), `GET /api/v1/auth/csrf` (`200` + `CsrfTokenResponseSchema` + `apm_csrf` cookie), and `/api/v1` `Origin` rejection (`403 FORBIDDEN`) vs. unauthenticated login validation (`400 VALIDATION_ERROR`).

### 4. Code Quality Checks (`Prettier: PASS`, `ESLint: PASS`)
Observed command outputs on `git show agent/backend/T-008-wave1-app-wiring:<file>` at commit `65b0f84`:
- `apps/api/src/lib/env.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `apps/api/src/app.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `apps/api/src/server.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`
- `apps/api/src/app.test.ts`: `./node_modules/.bin/prettier --check --stdin-filepath` exit `0`; `./node_modules/.bin/eslint --stdin --stdin-filename` exit `0`

## Post-Merge Integration Verification Checklist

Branch `agent/backend/T-008-wave1-app-wiring` (`65b0f84`) is `APPROVED` for merge into `integration` upon explicit `master` authorization. After integration in the non-sandboxed workspace (since `supertest` loopback binds in `apps/api/src/app.test.ts` hit `EPERM` inside the subagent sandbox per `HANDOFF-T-008.md`), run:
1. `pnpm --filter @apm/api typecheck`
2. `pnpm --filter @apm/api test`
3. `pnpm --filter @apm/api build`
4. `pnpm --filter @apm/tests test`
