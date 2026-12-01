import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type DbHealthStatus = "up" | "down" | "unconfigured";

let pool: Pool | null = null;
let db: NodePgDatabase<typeof schema> | null = null;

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
export function getDb(): NodePgDatabase<typeof schema> {
  if (!db) {
    db = drizzle(getDbPool(), { schema });
  }

  return db;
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
