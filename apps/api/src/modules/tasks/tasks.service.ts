import {
  ERROR_CODES,
  type CreateTaskRequest,
  type MoveTaskRequest,
  type SetTaskAssigneesRequest,
  type TaskCard,
  type UpdateTaskRequest,
} from "@apm/contracts";
import { withTransaction } from "../../db/client.js";
import { AppError } from "../../lib/errors.js";
import {
  deleteTaskRow,
  findColumnById,
  findProjectMemberUserIds,
  findTaskRowById,
  hydrateTaskRows,
  insertTask,
  listColumnTasks,
  replaceTaskAssignments,
  updateTaskPlacement,
  updateTaskRow,
} from "./tasks.repository.js";

export const POSITION_STEP = 1000;

/**
 * Computes deterministic gap-indexed positions after inserting `movingId` at `targetIndex`.
 */
export function computeReorderedIds(
  orderedIds: string[],
  movingId: string,
  targetIndex: number,
): Array<{ id: string; position: number }> {
  const withoutMoving = orderedIds.filter((id) => id !== movingId);
  const clampedIndex = Math.max(0, Math.min(targetIndex, withoutMoving.length));
  withoutMoving.splice(clampedIndex, 0, movingId);
  return withoutMoving.map((id, idx) => ({
    id,
    position: idx * POSITION_STEP,
  }));
}

export async function createTask(
  columnId: string,
  projectId: string,
  actorUserId: string,
  input: CreateTaskRequest,
): Promise<TaskCard> {
  return withTransaction(async (tx) => {
    const column = await findColumnById(columnId, tx);
    if (!column || column.projectId !== projectId) {
      throw AppError.notFound("Column not found");
    }

    const existing = await listColumnTasks(columnId, tx);
    const last = existing.at(-1);
    const maxPosition = last ? last.position : -POSITION_STEP;
    const row = await insertTask(
      {
        projectId,
        columnId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        position: maxPosition + POSITION_STEP,
        createdBy: actorUserId,
      },
      tx,
    );

    const [hydrated] = await hydrateTaskRows([row], tx);
    if (!hydrated) {
      throw new Error("Failed to hydrate created task");
    }
    return hydrated;
  });
}

export async function getTaskById(taskId: string): Promise<TaskCard> {
  const row = await findTaskRowById(taskId);
  if (!row) {
    throw AppError.notFound("Task not found");
  }
  const [hydrated] = await hydrateTaskRows([row]);
  if (!hydrated) {
    throw AppError.notFound("Task not found");
  }
  return hydrated;
}

export async function updateTask(taskId: string, input: UpdateTaskRequest): Promise<TaskCard> {
  const updated = await updateTaskRow(taskId, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.dueDate !== undefined
      ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
      : {}),
  });

  if (!updated) {
    throw AppError.notFound("Task not found");
  }

  const [hydrated] = await hydrateTaskRows([updated]);
  if (!hydrated) {
    throw AppError.notFound("Task not found");
  }
  return hydrated;
}

export async function deleteTask(taskId: string): Promise<void> {
  const deleted = await deleteTaskRow(taskId);
  if (!deleted) {
    throw AppError.notFound("Task not found");
  }
}

export async function moveTask(
  taskId: string,
  projectId: string,
  input: MoveTaskRequest,
): Promise<TaskCard> {
  return withTransaction(async (tx) => {
    const task = await findTaskRowById(taskId, tx);
    if (!task) {
      throw AppError.notFound("Task not found");
    }

    const targetColumn = await findColumnById(input.targetColumnId, tx);
    if (!targetColumn) {
      throw AppError.validation("Target column does not exist", [
        { field: "targetColumnId", message: "Target column not found" },
      ]);
    }

    if (targetColumn.projectId !== projectId) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN,
        statusCode: 403,
        message: "Cannot move task to a column in another project",
      });
    }

    const sourceColumnId = task.columnId;
    const targetTasks = await listColumnTasks(targetColumn.id, tx);
    const reorderedTarget = computeReorderedIds(
      targetTasks.map((t) => t.id),
      task.id,
      input.position,
    );

    for (const item of reorderedTarget) {
      await updateTaskPlacement(item.id, targetColumn.id, item.position, tx);
    }

    if (sourceColumnId !== targetColumn.id) {
      const remainingSource = (await listColumnTasks(sourceColumnId, tx)).filter(
        (t) => t.id !== task.id,
      );
      for (const [i, remainingTask] of remainingSource.entries()) {
        const expectedPos = i * POSITION_STEP;
        if (remainingTask.position !== expectedPos) {
          await updateTaskPlacement(remainingTask.id, sourceColumnId, expectedPos, tx);
        }
      }
    }

    const refreshed = await findTaskRowById(task.id, tx);
    if (!refreshed) {
      throw AppError.notFound("Task not found");
    }
    const [hydrated] = await hydrateTaskRows([refreshed], tx);
    if (!hydrated) {
      throw AppError.notFound("Task not found");
    }
    return hydrated;
  });
}

export async function setTaskAssignees(
  taskId: string,
  projectId: string,
  input: SetTaskAssigneesRequest,
): Promise<TaskCard> {
  const uniqueUserIds = Array.from(new Set(input.userIds));

  return withTransaction(async (tx) => {
    const task = await findTaskRowById(taskId, tx);
    if (!task) {
      throw AppError.notFound("Task not found");
    }

    if (uniqueUserIds.length > 0) {
      const validMembers = await findProjectMemberUserIds(projectId, uniqueUserIds, tx);
      const invalidIds = uniqueUserIds.filter((id) => !validMembers.has(id));
      if (invalidIds.length > 0) {
        throw AppError.validation("All task assignees must be members of the project", [
          {
            field: "userIds",
            message: `Users not in project: ${invalidIds.join(", ")}`,
          },
        ]);
      }
    }

    await replaceTaskAssignments(taskId, uniqueUserIds, tx);
    const [hydrated] = await hydrateTaskRows([task], tx);
    if (!hydrated) {
      throw AppError.notFound("Task not found");
    }
    return hydrated;
  });
}
