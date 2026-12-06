import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  emitTaskCreated: vi.fn(),
  emitTaskUpdated: vi.fn(),
  emitTaskMoved: vi.fn(),
  createNotification: vi.fn(),
  findColumnById: vi.fn(),
  findProjectMemberUserIds: vi.fn(),
  findTaskRowById: vi.fn(),
  hydrateTaskRows: vi.fn(),
  insertTask: vi.fn(),
  listColumnTasks: vi.fn(),
  listTaskAssigneeUserIds: vi.fn(),
  replaceTaskAssignments: vi.fn(),
  updateTaskPlacement: vi.fn(),
  updateTaskRow: vi.fn(),
}));

vi.mock("../../db/client.js", () => ({ withTransaction: mocks.withTransaction }));

vi.mock("../../realtime/index.js", () => ({
  realtimeGateway: {
    emitTaskCreated: mocks.emitTaskCreated,
    emitTaskUpdated: mocks.emitTaskUpdated,
    emitTaskMoved: mocks.emitTaskMoved,
    emitTaskDeleted: vi.fn(),
    emitCommentCreated: vi.fn(),
    emitCommentDeleted: vi.fn(),
    emitNotificationCreated: vi.fn(),
    emitMemberRemoved: vi.fn(),
  },
}));

vi.mock("../notifications/notifications.service.js", () => ({
  createNotification: mocks.createNotification,
}));

vi.mock("./tasks.repository.js", () => ({
  findColumnById: mocks.findColumnById,
  findProjectMemberUserIds: mocks.findProjectMemberUserIds,
  findTaskRowById: mocks.findTaskRowById,
  hydrateTaskRows: mocks.hydrateTaskRows,
  insertTask: mocks.insertTask,
  listColumnTasks: mocks.listColumnTasks,
  listTaskAssigneeUserIds: mocks.listTaskAssigneeUserIds,
  replaceTaskAssignments: mocks.replaceTaskAssignments,
  updateTaskPlacement: mocks.updateTaskPlacement,
  updateTaskRow: mocks.updateTaskRow,
}));

import { createTask, moveTask, updateTask } from "./tasks.service.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const COLUMN_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_COLUMN_ID = "33333333-3333-4333-8333-333333333333";
const TASK_ID = "44444444-4444-4444-8444-444444444444";
const USER_ID = "55555555-5555-4555-8555-555555555555";
const BOARD_ID = "66666666-6666-4666-8666-666666666666";

const TASK_CARD = {
  id: TASK_ID,
  projectId: PROJECT_ID,
  columnId: COLUMN_ID,
  title: "Task",
  description: null,
  priority: "MEDIUM",
  dueDate: null,
  position: 0,
  createdBy: USER_ID,
  assignees: [],
  commentCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function mockCommitOrder(order: string[]): void {
  mocks.withTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
    const result = await fn({});
    order.push("commit");
    return result;
  });
}

describe("task service realtime emission ordering (ADR-005)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("emits task:created only after the create transaction commits", async () => {
    const order: string[] = [];
    mockCommitOrder(order);
    mocks.findColumnById.mockResolvedValue({
      id: COLUMN_ID,
      projectId: PROJECT_ID,
      boardId: BOARD_ID,
    });
    mocks.listColumnTasks.mockResolvedValue([]);
    mocks.insertTask.mockResolvedValue({ id: TASK_ID });
    mocks.hydrateTaskRows.mockResolvedValue([TASK_CARD]);
    mocks.emitTaskCreated.mockImplementation(async () => {
      order.push("emit");
    });

    const result = await createTask(COLUMN_ID, PROJECT_ID, USER_ID, {
      title: "New task",
      priority: "MEDIUM",
    });

    expect(result).toEqual(TASK_CARD);
    expect(order).toEqual(["commit", "emit"]);
  });

  it("does not emit task:created when the create transaction rolls back", async () => {
    mocks.withTransaction.mockRejectedValue(new Error("create rollback"));

    await expect(
      createTask(COLUMN_ID, PROJECT_ID, USER_ID, { title: "New task", priority: "MEDIUM" }),
    ).rejects.toThrow("create rollback");

    expect(mocks.emitTaskCreated).not.toHaveBeenCalled();
  });

  it("emits task:moved only after the move transaction commits", async () => {
    const order: string[] = [];
    mockCommitOrder(order);
    mocks.findTaskRowById.mockResolvedValue({
      id: TASK_ID,
      columnId: COLUMN_ID,
      projectId: PROJECT_ID,
    });
    mocks.findColumnById.mockResolvedValue({
      id: TARGET_COLUMN_ID,
      projectId: PROJECT_ID,
      boardId: BOARD_ID,
    });
    mocks.listColumnTasks.mockResolvedValue([]);
    mocks.updateTaskPlacement.mockResolvedValue(undefined);
    mocks.hydrateTaskRows.mockResolvedValue([{ ...TASK_CARD, columnId: TARGET_COLUMN_ID }]);
    mocks.emitTaskMoved.mockImplementation(async () => {
      order.push("emit");
    });

    const result = await moveTask(TASK_ID, PROJECT_ID, {
      targetColumnId: TARGET_COLUMN_ID,
      position: 0,
    });

    expect(result.columnId).toBe(TARGET_COLUMN_ID);
    expect(order).toEqual(["commit", "emit"]);
    expect(mocks.emitTaskMoved).toHaveBeenCalledWith(TASK_ID, TARGET_COLUMN_ID, 0);
  });

  it("does not emit task:moved when the move transaction fails", async () => {
    mocks.withTransaction.mockRejectedValue(new Error("move rollback"));

    await expect(
      moveTask(TASK_ID, PROJECT_ID, { targetColumnId: TARGET_COLUMN_ID, position: 0 }),
    ).rejects.toThrow("move rollback");

    expect(mocks.emitTaskMoved).not.toHaveBeenCalled();
  });

  it("emits task:updated after a successful update", async () => {
    mocks.updateTaskRow.mockResolvedValue({ id: TASK_ID, columnId: COLUMN_ID });
    mocks.hydrateTaskRows.mockResolvedValue([{ ...TASK_CARD, title: "Renamed" }]);

    const result = await updateTask(TASK_ID, { title: "Renamed" });

    expect(result.title).toBe("Renamed");
    expect(mocks.emitTaskUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ id: TASK_ID, title: "Renamed" }),
    );
  });

  it("does not emit task:updated when the task does not exist", async () => {
    mocks.updateTaskRow.mockResolvedValue(undefined);

    await expect(updateTask(TASK_ID, { title: "Renamed" })).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mocks.emitTaskUpdated).not.toHaveBeenCalled();
  });
});
