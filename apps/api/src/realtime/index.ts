import { type RealtimeGateway } from "./gateway.js";
import type { Comment, Notification, TaskCard } from "@apm/contracts";

let activeGateway: RealtimeGateway | null = null;

/**
 * Registers the runtime realtime gateway instance used by REST services for
 * post-commit domain-event emission and board evictions.
 */
export function setRealtimeGateway(gateway: RealtimeGateway): void {
  activeGateway = gateway;
}

/**
 * Realtime facade consumed by REST services. Broadcasting is delegated to the
 * runtime gateway registered during server bootstrap; when no gateway is
 * registered (e.g. tests or embedders) delivery degrades to a no-op so REST
 * business operations never depend on realtime connectivity.
 */
export const realtimeGateway = {
  emitTaskCreated: async (task: TaskCard): Promise<void> => {
    await activeGateway?.emitTaskCreated(task);
  },
  emitTaskUpdated: async (task: TaskCard): Promise<void> => {
    await activeGateway?.emitTaskUpdated(task);
  },
  emitTaskMoved: async (taskId: string, columnId: string, position: number): Promise<void> => {
    await activeGateway?.emitTaskMoved(taskId, columnId, position);
  },
  emitTaskDeleted: async (taskId: string, boardId: string): Promise<void> => {
    await activeGateway?.emitTaskDeleted(taskId, boardId);
  },
  emitCommentCreated: async (taskId: string, comment: Comment): Promise<void> => {
    await activeGateway?.emitCommentCreated(taskId, comment);
  },
  emitCommentDeleted: async (taskId: string, commentId: string): Promise<void> => {
    await activeGateway?.emitCommentDeleted(taskId, commentId);
  },
  emitNotificationCreated: async (notification: Notification): Promise<void> => {
    await activeGateway?.emitNotificationCreated(notification);
  },
  emitMemberRemoved: async (projectId: string, userId: string): Promise<void> => {
    await activeGateway?.emitMemberRemoved(projectId, userId);
  },
};
