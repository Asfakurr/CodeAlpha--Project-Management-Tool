import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type DbHealthStatus = "up" | "down" | "unconfigured";
export type DbInstance = NodePgDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<DbInstance["transaction"]>[0]>[0];
export type DbExecutor = DbInstance | DbTransaction;

let pool: Pool | null = null;
let db: DbInstance | null = null;

function getDatabaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL?.trim();
  return url ? url : undefined;
}

/**
 * Returns the lazily initialized PostgreSQL connection pool.
 * Throws if `DATABASE_URL` is unset or empty.
 */
export function getDbPool(): Pool {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!pool) {
    pool = new Pool({ connectionString });
    pool.on("error", () => {
      // Prevent unhandled 'error' events on idle clients from crashing the process.
    });
  }

  return pool;
}

/**
 * Returns the lazily initialized Drizzle ORM instance bound to the schema.
 */
export function getDb(): DbInstance {
  if (!db) {
    db = drizzle(getDbPool(), { schema });
  }

  return db;
}

/**
 * Executes a callback inside a PostgreSQL transaction bound to the Drizzle schema.
 */
export async function withTransaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return getDb().transaction(fn);
}

/**
 * Checks PostgreSQL connectivity for `/api/v1/health`.
 * Returns `"unconfigured"` cleanly when `DATABASE_URL` is unset or empty.
 */
export async function checkDbHealth(): Promise<DbHealthStatus> {
  if (!getDatabaseUrl()) {
    return "unconfigured";
  }

  try {
    await getDbPool().query("SELECT 1");
    return "up";
  } catch {
    return "down";
  }
}

/**
 * Gracefully closes the active PostgreSQL connection pool and clears cached instances.
 */
export async function closeDbPool(): Promise<void> {
  if (pool) {
    const activePool = pool;
    pool = null;
    db = null;
    await activePool.end();
  }
}
