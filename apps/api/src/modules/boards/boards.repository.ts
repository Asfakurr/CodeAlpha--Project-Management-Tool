import type { BoardColumn, BoardSummary } from "@apm/contracts";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb, type DbExecutor } from "../../db/client.js";
import { boardColumns, boards, tasks } from "../../db/schema.js";
import { toBoardSummary } from "../projects/projects.repository.js";
import type { TaskRow } from "../tasks/tasks.repository.js";

export function toBoardColumn(row: typeof boardColumns.$inferSelect): BoardColumn {
  return {
    id: row.id,
    boardId: row.boardId,
    projectId: row.projectId,
    title: row.title,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findBoardById(
  boardId: string,
  executor: DbExecutor = getDb(),
): Promise<BoardSummary | null> {
  const [row] = await executor.select().from(boards).where(eq(boards.id, boardId)).limit(1);
  return row ? toBoardSummary(row) : null;
}

export async function insertBoard(input: {
  projectId: string;
  name: string;
  position: number;
}): Promise<BoardSummary> {
  const [created] = await getDb().insert(boards).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert board");
  }
  return toBoardSummary(created);
}

export async function updateBoardRow(boardId: string, name: string): Promise<BoardSummary | null> {
  const [updated] = await getDb()
    .update(boards)
    .set({ name })
    .where(eq(boards.id, boardId))
    .returning();
  return updated ? toBoardSummary(updated) : null;
}

export async function deleteBoardRow(boardId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(boards)
    .where(eq(boards.id, boardId))
    .returning({ id: boards.id });
  return deleted.length > 0;
}

export async function listBoardColumns(
  boardId: string,
  executor: DbExecutor = getDb(),
): Promise<BoardColumn[]> {
  const rows = await executor
    .select()
    .from(boardColumns)
    .where(eq(boardColumns.boardId, boardId))
    .orderBy(asc(boardColumns.position), asc(boardColumns.createdAt));
  return rows.map(toBoardColumn);
}

export async function listTasksForColumns(
  columnIds: string[],
  executor: DbExecutor = getDb(),
): Promise<TaskRow[]> {
  if (columnIds.length === 0) {
    return [];
  }
  return executor
    .select()
    .from(tasks)
    .where(inArray(tasks.columnId, columnIds))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
}

export async function insertColumn(
  input: {
    boardId: string;
    projectId: string;
    title: string;
    position: number;
  },
  executor: DbExecutor = getDb(),
): Promise<BoardColumn> {
  const [created] = await executor.insert(boardColumns).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert column");
  }
  return toBoardColumn(created);
}

export async function findColumnRow(
  columnId: string,
  executor: DbExecutor = getDb(),
): Promise<BoardColumn | null> {
  const [row] = await executor
    .select()
    .from(boardColumns)
    .where(eq(boardColumns.id, columnId))
    .limit(1);
  return row ? toBoardColumn(row) : null;
}

export async function updateColumnRow(
  columnId: string,
  patch: { title?: string; position?: number },
  executor: DbExecutor = getDb(),
): Promise<BoardColumn | null> {
  const [updated] = await executor
    .update(boardColumns)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.position !== undefined ? { position: patch.position } : {}),
    })
    .where(eq(boardColumns.id, columnId))
    .returning();
  return updated ? toBoardColumn(updated) : null;
}

export async function deleteColumnRow(columnId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(boardColumns)
    .where(eq(boardColumns.id, columnId))
    .returning({ id: boardColumns.id });
  return deleted.length > 0;
}
