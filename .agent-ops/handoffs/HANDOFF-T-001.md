# HANDOFF-T-001: Wave 0 DB & Auth Foundation Scaffolding

- **Task ID:** `T-001`
- **Owner:** `db-auth-agent`
- **Base Commit:** `90eb06c` (`integration`)
- **Branch:** `agent/db-auth/T-001-wave0-db-auth-scaffold`
- **Status:** Ready for Master / Reviewer integration & root verification (`vitest`, `typecheck`, `eslint`, `prettier`)

## Delivered Files (Strictly Owned Paths)

1. `apps/api/drizzle.config.ts`
   - Drizzle Kit config with `dialect: "postgresql"`, `schema: "./src/db/schema.ts"`, `out: "./src/db/migrations"`, and `dbCredentials.url: process.env.DATABASE_URL ?? ""`.
2. `apps/api/src/db/schema.ts`
   - Placeholder schema module (`export {}`) noting Wave 1 PostgreSQL tables will be added here.
3. `apps/api/src/db/client.ts`
   - Exports `DbHealthStatus` (`"up" | "down" | "unconfigured"`), `getDbPool()`, `getDb()`, `checkDbHealth()`, and `closeDbPool()`.
   - Uses lazy `pg.Pool` + `drizzle(pool, { schema })` initialization, registers an `error` listener on idle pool clients, returns `"unconfigured"` cleanly when `DATABASE_URL` is unset/empty/whitespace without creating a pool, returns `"up"` when `SELECT 1` succeeds, and returns `"down"` on query/connection errors.
4. `apps/api/src/auth/index.ts`
   - Exports placeholder types only: `ProjectRole = "OWNER" | "MEMBER"` and `AuthUser` (`id`, `email`, `name`), noting Wave 1 auth & RBAC implementation.
5. `apps/api/src/db/client.test.ts`
   - Vitest unit tests verifying `checkDbHealth()` returns `"unconfigured"` when `DATABASE_URL` is unset or whitespace-only, restoring `DATABASE_URL` and calling `closeDbPool()` in `afterEach`.
6. `.agent-ops/handoffs/HANDOFF-T-001.md`
   - This handoff report.

## Wave 0 Guardrail Compliance

- No feature tables, migrations, registration/login handlers, JWT signing, or RBAC middleware were implemented.
- No forbidden paths (`package.json`, `pnpm-lock.yaml`, `apps/api/package.json`, `apps/web/**`, `apps/api/src/modules/**`, `.agent-ops/comms/messages.jsonl`, `.agent-ops/state/*.json`) were modified or staged.

## Verification Executed & Observed Output

1. `pnpm install --offline --frozen-lockfile`
   - **Exit code:** `1`
   - **Observed output:** `ERR_PNPM_NO_OFFLINE_TARBALL` (`node_modules` is intentionally populated on the `integration` root rather than inside isolated worktrees).
2. `which tsc vitest eslint prettier`
   - **Observed output:** `tsc not found`, `vitest not found`, `eslint not found`, `prettier not found` (`node v26.13.1`, `pnpm 12.21.0`).
   - **Follow-up required on `integration`:** Run `pnpm --filter @apm/api test`, `pnpm --filter @apm/api typecheck`, `pnpm lint`, and `pnpm format:check` on the `integration` root once merged with `T-002` (`apps/api/tsconfig.json`, `apps/api/vitest.config.ts`).
3. `node -e "import('./apps/api/src/db/schema.ts').then(m => console.log('schema exports:', Object.keys(m))); import('./apps/api/src/auth/index.ts').then(m => console.log('auth exports:', Object.keys(m)));"`
   - **Exit code:** `0`
   - **Observed output:**
     - `schema exports: []`
     - `auth exports: []`
4. `node --input-type=module` TypeScript syntax check via `node:module` `stripTypeScriptTypes` across all 5 `.ts` files:
   - **Exit code:** `0`
   - **Observed output:**
     - `OK stripTypeScriptTypes: apps/api/drizzle.config.ts (231 chars)`
     - `OK stripTypeScriptTypes: apps/api/src/db/schema.ts (248 chars)`
     - `OK stripTypeScriptTypes: apps/api/src/db/client.ts (1749 chars)`
     - `OK stripTypeScriptTypes: apps/api/src/db/client.test.ts (849 chars)`
     - `OK stripTypeScriptTypes: apps/api/src/auth/index.ts (442 chars)`
