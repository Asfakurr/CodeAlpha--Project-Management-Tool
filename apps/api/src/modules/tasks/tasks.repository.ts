import type { TaskCard, TaskPriority, UserSummary } from "@apm/contracts";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { getDb, type DbExecutor } from "../../db/client.js";
import {
  boardColumns,
  comments,
  projectMembers,
  taskAssignments,
  tasks,
  users,
} from "../../db/schema.js";
import { toUserSummary } from "../users/users.repository.js";

export type TaskRow = typeof tasks.$inferSelect;

export async function hydrateTaskRows(
  rows: TaskRow[],
  executor: DbExecutor = getDb(),
): Promise<TaskCard[]> {
  if (rows.length === 0) {
    return [];
  }

  const taskIds = rows.map((row) => row.id);

  const [assignmentRows, commentCountRows] = await Promise.all([
    executor
      .select({
        taskId: taskAssignments.taskId,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(taskAssignments)
      .innerJoin(users, eq(taskAssignments.userId, users.id))
      .where(inArray(taskAssignments.taskId, taskIds))
      .orderBy(asc(taskAssignments.assignedAt)),
    executor
      .select({
        taskId: comments.taskId,
        total: count(comments.id),
      })
      .from(comments)
      .where(inArray(comments.taskId, taskIds))
      .groupBy(comments.taskId),
  ]);

  const assigneesByTask = new Map<string, UserSummary[]>();
  for (const row of assignmentRows) {
    const list = assigneesByTask.get(row.taskId) ?? [];
    list.push(toUserSummary(row.user));
    assigneesByTask.set(row.taskId, list);
  }

  const countByTask = new Map<string, number>();
  for (const row of commentCountRows) {
    countByTask.set(row.taskId, Number(row.total));
  }

  return rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    priority: row.priority,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    position: row.position,
    createdBy: row.createdBy,
    assignees: assigneesByTask.get(row.id) ?? [],
    commentCount: countByTask.get(row.id) ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function findColumnById(columnId: string, executor: DbExecutor = getDb()) {
  const [column] = await executor
    .select()
    .from(boardColumns)
    .where(eq(boardColumns.id, columnId))
    .limit(1);
  return column ?? null;
}

export async function listColumnTasks(
  columnId: string,
  executor: DbExecutor = getDb(),
): Promise<TaskRow[]> {
  return executor
    .select()
    .from(tasks)
    .where(eq(tasks.columnId, columnId))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
}

export async function insertTask(
  input: {
    projectId: string;
    columnId: string;
    title: string;
    description: string | null;
    priority: TaskPriority;
    dueDate: Date | null;
    position: number;
    createdBy: string;
  },
  executor: DbExecutor = getDb(),
): Promise<TaskRow> {
  const [created] = await executor.insert(tasks).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert task");
  }
  return created;
}

export async function findTaskRowById(
  taskId: string,
  executor: DbExecutor = getDb(),
): Promise<TaskRow | null> {
  const [row] = await executor.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  return row ?? null;
}

export async function updateTaskRow(
  taskId: string,
  patch: {
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    dueDate?: Date | null;
  },
  executor: DbExecutor = getDb(),
): Promise<TaskRow | null> {
  const [updated] = await executor
    .update(tasks)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
    })
    .where(eq(tasks.id, taskId))
    .returning();
  return updated ?? null;
}

export async function deleteTaskRow(taskId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(tasks)
    .where(eq(tasks.id, taskId))
    .returning({ id: tasks.id });
  return deleted.length > 0;
}

export async function updateTaskPlacement(
  taskId: string,
  columnId: string,
  position: number,
  executor: DbExecutor,
): Promise<void> {
  await executor.update(tasks).set({ columnId, position }).where(eq(tasks.id, taskId));
}

export async function findProjectMemberUserIds(
  projectId: string,
  userIds: string[],
  executor: DbExecutor = getDb(),
): Promise<Set<string>> {
  if (userIds.length === 0) {
    return new Set();
  }
  const rows = await executor
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), inArray(projectMembers.userId, userIds)));
  return new Set(rows.map((r) => r.userId));
}

export async function listTaskAssigneeUserIds(
  taskId: string,
  executor: DbExecutor = getDb(),
): Promise<string[]> {
  const rows = await executor
    .select({ userId: taskAssignments.userId })
    .from(taskAssignments)
    .where(eq(taskAssignments.taskId, taskId));
  return rows.map((r) => r.userId);
}

export async function replaceTaskAssignments(
  taskId: string,
  userIds: string[],
  executor: DbExecutor,
): Promise<void> {
  await executor.delete(taskAssignments).where(eq(taskAssignments.taskId, taskId));
  if (userIds.length > 0) {
    await executor.insert(taskAssignments).values(
      userIds.map((userId) => ({
        taskId,
        userId,
      })),
    );
  }
}
