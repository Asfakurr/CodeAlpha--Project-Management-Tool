import { and, eq } from "drizzle-orm";
import type { Server as SocketIOServer } from "socket.io";
import { z } from "zod";
import { ERROR_CODES, type Comment, type Notification, type TaskCard } from "@apm/contracts";
import { getAuthConfig, verifySocketAuth, type AuthConfig } from "../auth/index.js";
import { AppError } from "../lib/errors.js";
import { getDb } from "../db/client.js";
import { boardColumns, boards, projectMembers, tasks } from "../db/schema.js";
import { domainEvents } from "./events.js";

export interface RealtimeGateway {
  setup(io: SocketIOServer): void;
  emitTaskCreated(task: TaskCard): Promise<void>;
  emitTaskUpdated(task: TaskCard): Promise<void>;
  emitTaskMoved(taskId: string, columnId: string, position: number): Promise<void>;
  emitTaskDeleted(taskId: string, boardId: string): Promise<void>;
  emitCommentCreated(taskId: string, comment: Comment): Promise<void>;
  emitCommentDeleted(taskId: string, commentId: string): Promise<void>;
  emitNotificationCreated(notification: Notification): Promise<void>;
  emitMemberRemoved(projectId: string, userId: string): Promise<void>;
}

interface BoardJoinPayload {
  boardId: string;
}

const boardJoinPayloadSchema = z.object({
  boardId: z.string().uuid(),
});

function parseBoardJoinPayload(raw: unknown): BoardJoinPayload {
  const parsed = boardJoinPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw AppError.validation("Invalid board join payload", [
      { field: "boardId", message: "Board ID must be a valid UUID" },
    ]);
  }
  return parsed.data;
}

/**
 * Creates the Socket.IO gateway attached to the existing Express `http.Server`.
 * Auth, rooms, and event broadcasting follow ADR-005.
 */
export function createRealtimeGateway(deps: {
  io: SocketIOServer;
  authConfig?: AuthConfig;
}): RealtimeGateway {
  const io = deps.io;
  const authConfig = deps.authConfig ?? getAuthConfig();
  const userSockets = new Map<string, Set<string>>();

  function personalRoom(userId: string): string {
    return `user:${userId}`;
  }

  function boardRoom(boardId: string): string {
    return `board:${boardId}`;
  }

  async function boardIdFromColumnId(columnId: string): Promise<string | null> {
    const rows = await getDb()
      .select({ id: boardColumns.boardId })
      .from(boardColumns)
      .where(eq(boardColumns.id, columnId));
    const row = rows[0];
    return row?.id ?? null;
  }

  async function boardIdFromTask(taskId: string): Promise<string | null> {
    const taskRows = await getDb()
      .select({ columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId));
    const task = taskRows[0];
    if (!task) {
      return null;
    }
    const columnRows = await getDb()
      .select({ id: boardColumns.boardId })
      .from(boardColumns)
      .where(eq(boardColumns.id, task.columnId));
    return columnRows[0]?.id ?? null;
  }

  function evictUserSockets(userId: string): void {
    const socketIds = userSockets.get(userId);
    if (!socketIds) {
      return;
    }
    for (const socketId of [...socketIds]) {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) {
        continue;
      }
      for (const room of [...socket.rooms]) {
        socket.leave(room);
      }
    }
    socketIds.clear();
  }

  async function emitTaskCreated(task: TaskCard): Promise<void> {
    const boardId = await boardIdFromColumnId(task.columnId);
    if (!boardId) {
      return;
    }
    io.to(boardRoom(boardId)).emit("task:created", { type: "task:created", task });
  }

  async function emitTaskUpdated(task: TaskCard): Promise<void> {
    const boardId = await boardIdFromColumnId(task.columnId);
    if (!boardId) {
      return;
    }
    io.to(boardRoom(boardId)).emit("task:updated", { type: "task:updated", task });
  }

  async function emitTaskMoved(taskId: string, columnId: string, position: number): Promise<void> {
    const boardId = await boardIdFromColumnId(columnId);
    if (!boardId) {
      return;
    }
    io.to(boardRoom(boardId)).emit("task:moved", {
      type: "task:moved",
      taskId,
      columnId,
      position,
    });
  }

  async function emitTaskDeleted(taskId: string, boardId: string): Promise<void> {
    io.to(boardRoom(boardId)).emit("task:deleted", { type: "task:deleted", taskId });
  }

  async function emitCommentCreated(taskId: string, comment: Comment): Promise<void> {
    const boardId = await boardIdFromTask(taskId);
    if (!boardId) {
      return;
    }
    io.to(boardRoom(boardId)).emit("comment:created", { type: "comment:created", comment });
  }

  async function emitCommentDeleted(taskId: string, commentId: string): Promise<void> {
    const boardId = await boardIdFromTask(taskId);
    if (!boardId) {
      return;
    }
    io.to(boardRoom(boardId)).emit("comment:deleted", {
      type: "comment:deleted",
      taskId,
      commentId,
    });
  }

  async function emitNotificationCreated(notification: Notification): Promise<void> {
    io.to(personalRoom(notification.recipientId)).emit("notification:new", {
      type: "notification:new",
      notification,
    });
  }

  async function emitMemberRemoved(projectId: string, userId: string): Promise<void> {
    io.to(personalRoom(userId)).emit("project:member_removed", {
      type: "project:member_removed",
      projectId,
      userId,
    });
    evictUserSockets(userId);
  }

  const gateway: RealtimeGateway = {
    setup(io: SocketIOServer): void {
      io.use(async (socket, next) => {
        try {
          const user = await verifySocketAuth(
            {
              cookieHeader: socket.handshake.headers.cookie ?? undefined,
              origin: socket.handshake.headers.origin ?? undefined,
            },
            authConfig,
          );
          socket.data.user = user;
          let socketIds = userSockets.get(user.id);
          if (!socketIds) {
            socketIds = new Set<string>();
            userSockets.set(user.id, socketIds);
          }
          socketIds.add(socket.id);
          socket.join(personalRoom(user.id));
          next();
        } catch (err) {
          // Socket.IO only serializes `message` and `data` to the client, so attach
          // the structured AppError code/status for machine-readable connect_error.
          if (err instanceof AppError) {
            (err as AppError & { data?: { code: string; statusCode: number } }).data = {
              code: err.code,
              statusCode: err.statusCode,
            };
          }
          next(err as Error);
        }
      });

      io.on("connection", (socket) => {
        socket.on("board:join", async (payload, ack) => {
          try {
            const { boardId } = parseBoardJoinPayload(payload);
            const boardRows = await getDb()
              .select({ id: boards.id, projectId: boards.projectId })
              .from(boards)
              .where(eq(boards.id, boardId))
              .limit(1);
            const board = boardRows[0];
            if (!board) {
              ack?.(null, {
                ok: false,
                error: { code: ERROR_CODES.NOT_FOUND, message: "Board not found" },
              });
              return;
            }

            const memberRows = await getDb()
              .select({ userId: projectMembers.userId })
              .from(projectMembers)
              .where(
                and(
                  eq(projectMembers.projectId, board.projectId),
                  eq(projectMembers.userId, socket.data.user!.id),
                ),
              )
              .limit(1);
            const member = memberRows[0];
            if (!member) {
              ack?.(null, {
                ok: false,
                error: {
                  code: ERROR_CODES.FORBIDDEN,
                  message: "You do not have access to this board",
                },
              });
              return;
            }

            socket.join(boardRoom(boardId));
            ack?.(null, { ok: true });
          } catch {
            ack?.(null, {
              ok: false,
              error: { code: ERROR_CODES.INTERNAL_ERROR, message: "Failed to join board" },
            });
          }
        });

        socket.on("board:leave", (payload: { boardId: string }) => {
          socket.leave(boardRoom(payload.boardId));
        });

        socket.on("disconnect", () => {
          const user = socket.data.user;
          if (!user) {
            return;
          }
          const socketIds = userSockets.get(user.id);
          if (socketIds) {
            socketIds.delete(socket.id);
            if (socketIds.size === 0) {
              userSockets.delete(user.id);
            }
          }
        });
      });

      domainEvents.on("task:created", (event) => {
        if (event.type === "task:created") {
          void emitTaskCreated(event.task);
        }
      });
      domainEvents.on("task:updated", (event) => {
        if (event.type === "task:updated") {
          void emitTaskUpdated(event.task);
        }
      });
      domainEvents.on("task:moved", (event) => {
        if (event.type === "task:moved") {
          void emitTaskMoved(event.taskId, event.columnId, event.position);
        }
      });
      domainEvents.on("comment:created", (event) => {
        if (event.type === "comment:created") {
          void emitCommentCreated(event.comment.taskId, event.comment);
        }
      });
      domainEvents.on("notification:new", (event) => {
        if (event.type === "notification:new") {
          void emitNotificationCreated(event.notification);
        }
      });
      domainEvents.on("project:member_removed", (event) => {
        if (event.type === "project:member_removed") {
          void emitMemberRemoved(event.projectId, event.userId);
        }
      });
    },

    emitTaskCreated: (task: TaskCard): Promise<void> => emitTaskCreated(task),
    emitTaskUpdated: (task: TaskCard): Promise<void> => emitTaskUpdated(task),
    emitTaskMoved: (taskId: string, columnId: string, position: number): Promise<void> =>
      emitTaskMoved(taskId, columnId, position),
    emitTaskDeleted: (taskId: string, boardId: string): Promise<void> =>
      emitTaskDeleted(taskId, boardId),
    emitCommentCreated: (taskId: string, comment: Comment): Promise<void> =>
      emitCommentCreated(taskId, comment),
    emitCommentDeleted: (taskId: string, commentId: string): Promise<void> =>
      emitCommentDeleted(taskId, commentId),
    emitNotificationCreated: (notification: Notification): Promise<void> =>
      emitNotificationCreated(notification),
    emitMemberRemoved: (projectId: string, userId: string): Promise<void> =>
      emitMemberRemoved(projectId, userId),
  };

  return gateway;
}
