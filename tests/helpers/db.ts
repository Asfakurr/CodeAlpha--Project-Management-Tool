import { Pool } from "pg";
import { closeDbPool, getDb } from "../../apps/api/src/db/client.js";
import { DEFAULT_SEED_PASSWORD, seedDatabase } from "../../apps/api/src/db/seed.js";

export const DEFAULT_TEST_DATABASE_URL =
  "postgresql://apm:apm_dev_password@localhost:5433/apm_test";

export const TEST_JWT_ACCESS_SECRET = "test-jwt-access-secret-minimum-32-chars!";
export const TEST_JWT_REFRESH_SECRET = "test-jwt-refresh-secret-minimum-32-chars";
export const TEST_CORS_ORIGIN = "http://localhost:5173";

export const ALL_DB_TABLES = [
  "users",
  "refresh_tokens",
  "projects",
  "project_members",
  "boards",
  "board_columns",
  "tasks",
  "task_assignments",
  "comments",
  "notifications",
] as const;

const MANAGED_ENV_KEYS = [
  "DATABASE_URL",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "CORS_ORIGIN",
  "COOKIE_SECURE",
] as const;

type ManagedEnvKey = (typeof MANAGED_ENV_KEYS)[number];

export type EnvSnapshot = Record<string, string | undefined>;

let testPgPool: Pool | null = null;

/**
 * Resolves the PostgreSQL connection string for integration and security tests.
 */
export function getTestDatabaseUrl(): string {
  const fromEnv = process.env.TEST_DATABASE_URL?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_TEST_DATABASE_URL;
}

/**
 * Snapshots current test-managed `process.env` keys and configures deterministic
 * test environment variables for DB, JWT, CORS, and cookies.
 */
export function configureTestEnv(
  overrides: Partial<Record<ManagedEnvKey, string | undefined>> = {},
): EnvSnapshot {
  const snapshot: EnvSnapshot = {};
  for (const key of MANAGED_ENV_KEYS) {
    snapshot[key] = process.env[key];
  }

  const defaults: Record<ManagedEnvKey, string> = {
    DATABASE_URL: getTestDatabaseUrl(),
    JWT_ACCESS_SECRET: TEST_JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: TEST_JWT_REFRESH_SECRET,
    CORS_ORIGIN: TEST_CORS_ORIGIN,
    COOKIE_SECURE: "false",
  };

  for (const key of MANAGED_ENV_KEYS) {
    const value = key in overrides ? overrides[key] : defaults[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  return snapshot;
}

/**
 * Restores `process.env` keys previously captured by `configureTestEnv`.
 */
export function restoreTestEnv(snapshot: EnvSnapshot): void {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

/**
 * Returns a shared raw `pg.Pool` connected to `apm_test` for SQL assertions and truncation.
 */
export function getTestPgPool(): Pool {
  if (!testPgPool) {
    testPgPool = new Pool({ connectionString: getTestDatabaseUrl() });
    testPgPool.on("error", () => {
      // Prevent unhandled idle client errors from crashing Vitest workers.
    });
  }
  return testPgPool;
}

/**
 * Truncates all 10 application tables in `apm_test` with `RESTART IDENTITY CASCADE`.
 */
export async function truncateAllTables(): Promise<void> {
  const tableList = ALL_DB_TABLES.map((name) => `"${name}"`).join(", ");
  await getTestPgPool().query(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
}

/**
 * Cleanly closes both the test helper `pg.Pool` and `@apm/api`'s Drizzle DB pool.
 */
export async function closeAllDbPools(): Promise<void> {
  if (testPgPool) {
    const poolToClose = testPgPool;
    testPgPool = null;
    await poolToClose.end();
  }
  await closeDbPool();
}

export { closeDbPool, DEFAULT_SEED_PASSWORD, getDb, seedDatabase };
