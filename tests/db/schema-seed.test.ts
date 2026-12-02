import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ALL_DB_TABLES,
  closeAllDbPools,
  configureTestEnv,
  getDb,
  getTestPgPool,
  restoreTestEnv,
  seedDatabase,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

interface PgErrorShape {
  code?: string;
  constraint?: string;
}

async function queryCount(
  tableName: string,
  whereClause = "",
  params: unknown[] = [],
): Promise<number> {
  const suffix = whereClause ? ` WHERE ${whereClause}` : "";
  const result = await getTestPgPool().query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM "${tableName}"${suffix}`,
    params,
  );
  return Number(result.rows[0]?.count ?? "0");
}

async function expectPgError(
  promise: Promise<unknown>,
  expectedCode: string,
  expectedConstraint: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }

  expect(caught).toBeDefined();
  const pgErr = caught as PgErrorShape;
  expect(pgErr.code).toBe(expectedCode);
  expect(pgErr.constraint).toBe(expectedConstraint);
}

describe("PostgreSQL schema, seed idempotency, and constraints", () => {
  let envSnapshot: EnvSnapshot;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
  });

  beforeEach(async () => {
    await truncateAllTables();
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("contains all 10 Wave 1 tables in apm_test", async () => {
    const result = await getTestPgPool().query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );

    const existingTables = new Set(result.rows.map((row) => row.table_name));
    for (const table of ALL_DB_TABLES) {
      expect(existingTables.has(table)).toBe(true);
    }
  });

  it("runs seedDatabase(getDb()) idempotently across repeated invocations", async () => {
    const db = getDb();
    const firstRun = await seedDatabase(db);
    const secondRun = await seedDatabase(db);

    expect(secondRun).toEqual(firstRun);

    await expect(queryCount("users")).resolves.toBe(3);
    await expect(queryCount("projects")).resolves.toBe(2);
    await expect(queryCount("boards")).resolves.toBe(2);
    await expect(queryCount("board_columns")).resolves.toBe(6);
    await expect(queryCount("tasks")).resolves.toBe(3);
    await expect(queryCount("project_members")).resolves.toBe(3);
    await expect(queryCount("task_assignments")).resolves.toBe(4);
    await expect(queryCount("comments")).resolves.toBe(2);
  });

  it("enforces users_email_lower_idx against case-insensitive duplicate emails", async () => {
    const pool = getTestPgPool();
    await pool.query(
      `INSERT INTO "users" ("name", "email", "password_hash")
       VALUES ($1, $2, $3)`,
      ["Case User", "CaseSensitive@apm.local", "scrypt$placeholder"],
    );

    await expectPgError(
      pool.query(
        `INSERT INTO "users" ("name", "email", "password_hash")
         VALUES ($1, $2, $3)`,
        ["Duplicate Case User", "casesensitive@apm.local", "scrypt$placeholder"],
      ),
      "23505",
      "users_email_lower_idx",
    );
  });

  it("enforces comments_body_not_empty_check against empty and whitespace-only comments", async () => {
    const summary = await seedDatabase(getDb());
    const pool = getTestPgPool();

    const taskResult = await pool.query<{ id: string }>(
      `SELECT "id" FROM "tasks" WHERE "project_id" = $1 LIMIT 1`,
      [summary.projects.alphaId],
    );
    const taskId = taskResult.rows[0]?.id;
    expect(taskId).toBeTruthy();

    for (const blankBody of ["", "   ", " \t\n "]) {
      await expectPgError(
        pool.query(
          `INSERT INTO "comments" ("task_id", "author_id", "body")
           VALUES ($1, $2, $3)`,
          [taskId, summary.users.aliceId, blankBody],
        ),
        "23514",
        "comments_body_not_empty_check",
      );
    }
  });

  it("cascades project deletion to members, boards, columns, tasks, assignments, and comments", async () => {
    const summary = await seedDatabase(getDb());
    const pool = getTestPgPool();

    const alphaTasksRes = await pool.query<{ id: string }>(
      `SELECT "id" FROM "tasks" WHERE "project_id" = $1`,
      [summary.projects.alphaId],
    );
    const alphaTaskIds = alphaTasksRes.rows.map((row) => row.id);
    expect(alphaTaskIds).toHaveLength(2);

    await expect(
      queryCount("project_members", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(2);
    await expect(
      queryCount("boards", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(1);
    await expect(
      queryCount("board_columns", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(3);
    await expect(
      queryCount("tasks", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(2);
    await expect(
      queryCount("task_assignments", `"task_id" = ANY($1::uuid[])`, [alphaTaskIds]),
    ).resolves.toBe(3);
    await expect(
      queryCount("comments", `"task_id" = ANY($1::uuid[])`, [alphaTaskIds]),
    ).resolves.toBe(2);

    await pool.query(`DELETE FROM "projects" WHERE "id" = $1`, [summary.projects.alphaId]);

    await expect(queryCount("projects", `"id" = $1`, [summary.projects.alphaId])).resolves.toBe(0);
    await expect(
      queryCount("project_members", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(0);
    await expect(
      queryCount("boards", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(0);
    await expect(
      queryCount("board_columns", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(0);
    await expect(
      queryCount("tasks", `"project_id" = $1`, [summary.projects.alphaId]),
    ).resolves.toBe(0);
    await expect(
      queryCount("task_assignments", `"task_id" = ANY($1::uuid[])`, [alphaTaskIds]),
    ).resolves.toBe(0);
    await expect(
      queryCount("comments", `"task_id" = ANY($1::uuid[])`, [alphaTaskIds]),
    ).resolves.toBe(0);

    // Ensure sibling project (Project Beta) remains completely untouched.
    await expect(queryCount("projects", `"id" = $1`, [summary.projects.betaId])).resolves.toBe(1);
    await expect(
      queryCount("project_members", `"project_id" = $1`, [summary.projects.betaId]),
    ).resolves.toBe(1);
    await expect(
      queryCount("boards", `"project_id" = $1`, [summary.projects.betaId]),
    ).resolves.toBe(1);
    await expect(
      queryCount("board_columns", `"project_id" = $1`, [summary.projects.betaId]),
    ).resolves.toBe(3);
    await expect(queryCount("tasks", `"project_id" = $1`, [summary.projects.betaId])).resolves.toBe(
      1,
    );
  });
});
