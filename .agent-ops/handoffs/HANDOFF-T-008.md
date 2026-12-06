# HANDOFF — T-008: Phase 3 Wave 1 API App Wiring

- **Task ID:** `T-008`
- **From:** `backend-agent`
- **To:** `master` (for `reviewer-integrator-agent` & `qa-test-agent` integration verification)
- **Branch:** `agent/backend/T-008-wave1-app-wiring`
- **Worktree:** `/Users/asfakur/.gemini/antigravity-cli/worktrees/123cba9f-8a9b-4173-8467-2abd7281fbc0/subagent-Wave-1-Backend-Wirer-backend-agent-dfce9607`

## Scoped Files Modified / Created

- `apps/api/src/lib/env.ts` — Extended `envSchema` with optional `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN` (default `"15m"`), `JWT_REFRESH_EXPIRES_DAYS` (coerced integer `>= 1`, default `7`), and `COOKIE_SECURE` (`"true" | "false"`, default `"false"`). Normalized empty strings (`""`) to `undefined` for optional secrets (`DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) in `parseEnv`.
- `apps/api/src/app.ts` — Imported `checkDbHealth` from `./db/client.js` as the default DB health check in `createApp(deps)` (returning `"unconfigured"` safely when `DATABASE_URL` is unset), imported `createAuthRouter` and `verifyOriginAndCsrf` from `./auth/index.js`, mounted `app.use("/api/v1", verifyOriginAndCsrf)` after `cookieParser()` for `/api/v1` state-changing Origin/CSRF protection (without blocking unauthenticated `POST /api/v1/auth/login` or `/register`), and mounted `app.use("/api/v1/auth", createAuthRouter())`.
- `apps/api/src/server.ts` — Imported `closeDbPool` from `./db/client.js` and awaited `closeDbPool()` cleanly with error handling during `shutdown` after `server.close(...)` before calling `process.exit(...)`.
- `apps/api/src/app.test.ts` — Retained Wave 0 health and 404 tests; updated `parseEnv` defaults assertions for auth env vars; added tests for empty-string normalization of optional secrets, `GET /api/v1/auth/me` returning `401 UNAUTHENTICATED` matching `ApiErrorBodySchema`, `GET /api/v1/auth/csrf` returning `200` matching `CsrfTokenResponseSchema` and setting `apm_csrf` cookie, and `/api/v1` Origin guard rejecting disallowed `Origin` (`403 FORBIDDEN`) while allowing unauthenticated `POST /api/v1/auth/login` through to request validation (`400 VALIDATION_ERROR`).
- `.agent-ops/handoffs/HANDOFF-T-008.md` — This handoff artifact.

## Boundary Compliance

- Edited only the 5 owned paths listed above (`apps/api/src/lib/env.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/app.test.ts`, `.agent-ops/handoffs/HANDOFF-T-008.md`).
- No edits to `apps/api/src/db/**`, `apps/api/src/auth/**`, `apps/api/package.json`, `pnpm-lock.yaml`, `packages/contracts/**`, `apps/web/**`, `.agent-ops/comms/messages.jsonl`, or `.agent-ops/state/*.json`.
- No Wave 2 domain routes (`/projects`, `/boards`, `/columns`, `/tasks`, `/comments`) or Wave 3 (`/notifications`, Socket.IO) implemented.
- Did not run `pnpm install` or use `BypassSandbox: true`.

## Verification Results

1. **TypeScript typecheck, ESLint, and Prettier (with read-only temporary symlinks to `integration` `node_modules` and `packages/contracts/dist`, cleaned up via `trap EXIT`):**
   - `./node_modules/.bin/tsc -p apps/api/tsconfig.json --noEmit` — **Passed** (exit code `0`).
   - `./node_modules/.bin/tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --esModuleInterop apps/api/src/app.test.ts` — **Passed** (exit code `0`).
   - `./node_modules/.bin/eslint apps/api/src/lib/env.ts apps/api/src/app.ts apps/api/src/server.ts apps/api/src/app.test.ts` — **Passed** (exit code `0`).
   - `./node_modules/.bin/prettier --check apps/api/src/lib/env.ts apps/api/src/app.ts apps/api/src/server.ts apps/api/src/app.test.ts` — **Passed** (exit code `0`, `"All matched files use Prettier code style!"`).
2. **Vitest (`(cd apps/api && ./node_modules/.bin/vitest run)`):**
   - `src/db/client.test.ts` — **2 passed (2)**.
   - `src/auth/auth.test.ts` — **23 passed (23)**.
   - `src/app.test.ts` — **2 passed** (`parseEnv` defaults & empty-string normalization), **6 failed** with `Error: connect EPERM 127.0.0.1:<port> - Local (0.0.0.0:0)` because the subagent sandbox disallows loopback TCP connections/binds used by `supertest`.
   - **Action for `master` / `reviewer-integrator-agent`:** Re-run `pnpm --filter @apm/api test`, `pnpm --filter @apm/api build`, and `pnpm --filter @apm/tests test` in the non-sandboxed `integration` workspace after review/merge to verify all 6 `supertest` HTTP cases in `apps/api/src/app.test.ts` and `tests/api/health.test.ts`.
