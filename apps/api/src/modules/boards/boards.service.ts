import type {
  BoardColumn,
  BoardDetail,
  BoardSummary,
  CreateBoardRequest,
  CreateColumnRequest,
  ProjectRole,
  TaskCard,
  UpdateBoardRequest,
  UpdateColumnRequest,
} from "@apm/contracts";
import { withTransaction } from "../../db/client.js";
import { AppError } from "../../lib/errors.js";
import { listProjectBoards, listProjectMembers } from "../projects/projects.repository.js";
import { hydrateTaskRows } from "../tasks/tasks.repository.js";
import { computeReorderedIds, POSITION_STEP } from "../tasks/tasks.service.js";
import {
  deleteBoardRow,
  deleteColumnRow,
  findBoardById,
  findColumnRow,
  insertBoard,
  insertColumn,
  listBoardColumns,
  listTasksForColumns,
  updateBoardRow,
  updateColumnRow,
} from "./boards.repository.js";

export async function getProjectBoards(projectId: string): Promise<BoardSummary[]> {
  return listProjectBoards(projectId);
}

export async function createBoard(
  projectId: string,
  input: CreateBoardRequest,
): Promise<BoardSummary> {
  const existing = await listProjectBoards(projectId);
  const last = existing.at(-1);
  const maxPos = last ? last.position : -POSITION_STEP;
  return insertBoard({
    projectId,
    name: input.name,
    position: maxPos + POSITION_STEP,
  });
}

export async function getBoardDetail(boardId: string, role: ProjectRole): Promise<BoardDetail> {
  const board = await findBoardById(boardId);
  if (!board) {
    throw AppError.notFound("Board not found");
  }

  const [columns, members] = await Promise.all([
    listBoardColumns(boardId),
    listProjectMembers(board.projectId),
  ]);

  const rawTasks = await listTasksForColumns(columns.map((c) => c.id));
  const hydratedTasks = await hydrateTaskRows(rawTasks);

  const tasksByColumn = new Map<string, TaskCard[]>();
  for (const task of hydratedTasks) {
    const list = tasksByColumn.get(task.columnId) ?? [];
    list.push(task);
    tasksByColumn.set(task.columnId, list);
  }

  return {
    board,
    role,
    columns: columns.map((col) => ({
      ...col,
      tasks: tasksByColumn.get(col.id) ?? [],
    })),
    members,
  };
}

export async function updateBoard(
  boardId: string,
  input: UpdateBoardRequest,
): Promise<BoardSummary> {
  const updated = await updateBoardRow(boardId, input.name);
  if (!updated) {
    throw AppError.notFound("Board not found");
  }
  return updated;
}

export async function deleteBoard(boardId: string): Promise<void> {
  const deleted = await deleteBoardRow(boardId);
  if (!deleted) {
    throw AppError.notFound("Board not found");
  }
}

export async function createColumn(
  boardId: string,
  projectId: string,
  input: CreateColumnRequest,
): Promise<BoardColumn> {
  return withTransaction(async (tx) => {
    const existing = await listBoardColumns(boardId, tx);
    const last = existing.at(-1);
    const maxPos = last ? last.position : -POSITION_STEP;
    return insertColumn(
      {
        boardId,
        projectId,
        title: input.title,
        position: maxPos + POSITION_STEP,
      },
      tx,
    );
  });
}

export async function updateColumn(
  columnId: string,
  input: UpdateColumnRequest,
): Promise<BoardColumn> {
  return withTransaction(async (tx) => {
    const existing = await findColumnRow(columnId, tx);
    if (!existing) {
      throw AppError.notFound("Column not found");
    }

    if (input.title !== undefined) {
      await updateColumnRow(columnId, { title: input.title }, tx);
    }

    if (input.position !== undefined) {
      const siblings = await listBoardColumns(existing.boardId, tx);
      const reordered = computeReorderedIds(
        siblings.map((c) => c.id),
        columnId,
        input.position,
      );
      for (const item of reordered) {
        await updateColumnRow(item.id, { position: item.position }, tx);
      }
    }

    const refreshed = await findColumnRow(columnId, tx);
    if (!refreshed) {
      throw AppError.notFound("Column not found");
    }
    return refreshed;
  });
}

export async function deleteColumn(columnId: string): Promise<void> {
  const deleted = await deleteColumnRow(columnId);
  if (!deleted) {
    throw AppError.notFound("Column not found");
  }
}
