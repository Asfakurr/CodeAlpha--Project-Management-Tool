import { z } from "zod";
import { BoardColumnSchema, TaskCardSchema } from "./boards.js";
import { CommentSchema } from "./comments.js";
import { NotificationSchema } from "./notifications.js";

export const RealtimeEventNameSchema = z.enum([
  "task:created",
  "task:updated",
  "task:moved",
  "task:deleted",
  "column:created",
  "column:updated",
  "column:deleted",
  "comment:created",
  "comment:deleted",
  "notification:new",
  "project:member_removed",
]);
export type RealtimeEventName = z.infer<typeof RealtimeEventNameSchema>;

export const RealtimeTaskCreatedEventSchema = z.object({
  type: z.literal("task:created"),
  task: TaskCardSchema,
});
export const RealtimeTaskUpdatedEventSchema = z.object({
  type: z.literal("task:updated"),
  task: TaskCardSchema,
});
export const RealtimeTaskMovedEventSchema = z.object({
  type: z.literal("task:moved"),
  taskId: z.string().uuid(),
  columnId: z.string().uuid(),
  position: z.number().int().min(0),
});
export const RealtimeTaskDeletedEventSchema = z.object({
  type: z.literal("task:deleted"),
  taskId: z.string().uuid(),
});

export const RealtimeColumnCreatedEventSchema = z.object({
  type: z.literal("column:created"),
  column: BoardColumnSchema,
});
export const RealtimeColumnUpdatedEventSchema = z.object({
  type: z.literal("column:updated"),
  columnId: z.string().uuid(),
  title: z.string().min(1).max(120).optional(),
  position: z.number().int().min(0).optional(),
});
export const RealtimeColumnDeletedEventSchema = z.object({
  type: z.literal("column:deleted"),
  columnId: z.string().uuid(),
});

export const RealtimeCommentCreatedEventSchema = z.object({
  type: z.literal("comment:created"),
  comment: CommentSchema,
});
export const RealtimeCommentDeletedEventSchema = z.object({
  type: z.literal("comment:deleted"),
  commentId: z.string().uuid(),
  taskId: z.string().uuid(),
});

export const RealtimeNotificationNewEventSchema = z.object({
  type: z.literal("notification:new"),
  notification: NotificationSchema,
});

export const RealtimeProjectMemberRemovedEventSchema = z.object({
  type: z.literal("project:member_removed"),
  projectId: z.string().uuid(),
  userId: z.string().uuid(),
});

export const RealtimeEventSchema = z.discriminatedUnion("type", [
  RealtimeTaskCreatedEventSchema,
  RealtimeTaskUpdatedEventSchema,
  RealtimeTaskMovedEventSchema,
  RealtimeTaskDeletedEventSchema,
  RealtimeColumnCreatedEventSchema,
  RealtimeColumnUpdatedEventSchema,
  RealtimeColumnDeletedEventSchema,
  RealtimeCommentCreatedEventSchema,
  RealtimeCommentDeletedEventSchema,
  RealtimeNotificationNewEventSchema,
  RealtimeProjectMemberRemovedEventSchema,
]);
export type RealtimeEvent = z.infer<typeof RealtimeEventSchema>;
