import type { Comment, CreateCommentRequest, UpdateCommentRequest } from "@apm/contracts";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { AppError } from "../../lib/errors.js";
import { realtimeGateway } from "../../realtime/index.js";
import {
  createNotification,
  selectCommentNotificationRecipients,
} from "../notifications/notifications.service.js";
import { listTaskAssigneeUserIds } from "../tasks/tasks.repository.js";
import { tasks } from "../../db/schema.js";
import {
  deleteCommentRow,
  findCommentById,
  insertComment,
  listTaskComments,
  updateCommentRow,
} from "./comments.repository.js";

export async function getTaskComments(taskId: string): Promise<Comment[]> {
  return listTaskComments(taskId);
}

export async function createComment(
  taskId: string,
  authorId: string,
  input: CreateCommentRequest,
): Promise<Comment> {
  const comment = await insertComment({
    taskId,
    authorId,
    body: input.body,
  });

  const assigneeUserIds = await listTaskAssigneeUserIds(taskId);
  const recipients = selectCommentNotificationRecipients(assigneeUserIds, authorId);
  const taskRows = await getDb()
    .select({ projectId: tasks.projectId })
    .from(tasks)
    .where(eq(tasks.id, taskId));
  const projectId = taskRows[0]?.projectId ?? null;

  for (const recipientId of recipients) {
    const notification = await createNotification({
      recipientId,
      projectId,
      taskId,
      type: "COMMENT_ADDED",
      payload: { taskId, commentId: comment.id, authorId },
    });
    await realtimeGateway.emitNotificationCreated(notification);
  }

  await realtimeGateway.emitCommentCreated(taskId, comment);
  return comment;
}

export async function updateComment(
  commentId: string,
  input: UpdateCommentRequest,
): Promise<Comment> {
  const updated = await updateCommentRow(commentId, input.body);
  if (!updated) {
    throw AppError.notFound("Comment not found");
  }
  return updated;
}

export async function deleteComment(commentId: string): Promise<void> {
  const comment = await findCommentById(commentId);
  if (!comment) {
    throw AppError.notFound("Comment not found");
  }

  const deleted = await deleteCommentRow(commentId);
  if (!deleted) {
    throw AppError.notFound("Comment not found");
  }

  await realtimeGateway.emitCommentDeleted(comment.taskId, comment.id);
}
