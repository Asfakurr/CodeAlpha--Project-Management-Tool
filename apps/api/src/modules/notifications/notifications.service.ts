import { ERROR_CODES } from "@apm/contracts";
import { AppError } from "../../lib/errors.js";
import {
  countUnreadByRecipient,
  findNotificationById,
  insertNotification,
  listNotificationsByRecipient,
  markAllNotificationsReadByRecipient,
  markNotificationReadById,
} from "./notifications.repository.js";

/**
 * Lists notifications for the authenticated (recipient) user, newest first.
 */
export async function listNotifications(userId: string) {
  return listNotificationsByRecipient(userId);
}

/**
 * Returns the authenticated user's unread notification count.
 */
export async function getUnreadCount(userId: string) {
  return countUnreadByRecipient(userId);
}

/**
 * Marks a single notification as read. Only the recipient may read it.
 */
export async function markNotificationRead(userId: string, notificationId: string) {
  const notification = await findNotificationById(notificationId);
  if (!notification) {
    throw AppError.notFound("Notification not found");
  }

  if (notification.recipientId !== userId) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "You do not have access to this notification",
    });
  }

  const updated = await markNotificationReadById(notificationId);
  if (!updated) {
    throw AppError.notFound("Notification not found");
  }

  return updated;
}

/**
 * Marks all notifications of the authenticated (recipient) user as read.
 */
export async function markAllNotificationsRead(userId: string) {
  await markAllNotificationsReadByRecipient(userId);
  const unreadCount = await countUnreadByRecipient(userId);
  return { unreadCount };
}

/**
 * Persists a new notification for a single recipient.
 */
export async function createNotification(input: {
  recipientId: string;
  projectId: string | null;
  taskId: string | null;
  type: "TASK_ASSIGNED" | "COMMENT_ADDED" | "MEMBER_ADDED";
  payload: Record<string, unknown>;
}) {
  return insertNotification(input);
}

/**
 * Selects which task assignees receive a `COMMENT_ADDED` notification.
 * The comment author is excluded.
 */
export function selectCommentNotificationRecipients(
  taskAssigneeUserIds: string[],
  commentAuthorId: string | null,
): string[] {
  const recipients = taskAssigneeUserIds.filter((userId) => userId !== commentAuthorId);
  return Array.from(new Set(recipients));
}
