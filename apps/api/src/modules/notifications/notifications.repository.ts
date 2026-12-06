import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, type DbExecutor } from "../../db/client.js";
import { notifications } from "../../db/schema.js";
import type { Notification, NotificationType } from "@apm/contracts";

function toNotification(row: typeof notifications.$inferSelect): Notification {
  return {
    id: row.id,
    recipientId: row.recipientId,
    projectId: row.projectId,
    taskId: row.taskId,
    type: row.type,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Lists the authenticated user's notifications, newest first.
 */
export async function listNotificationsByRecipient(
  recipientId: string,
  executor: DbExecutor = getDb(),
): Promise<Notification[]> {
  const rows = await executor
    .select()
    .from(notifications)
    .where(eq(notifications.recipientId, recipientId))
    .orderBy(desc(notifications.createdAt));

  return rows.map(toNotification);
}

/**
 * Counts the user's unread notifications (readAt IS NULL).
 */
export async function countUnreadByRecipient(
  recipientId: string,
  executor: DbExecutor = getDb(),
): Promise<number> {
  const rows = await executor
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)));

  return rows.length;
}

/**
 * Finds a single notification by id.
 */
export async function findNotificationById(
  notificationId: string,
  executor: DbExecutor = getDb(),
): Promise<Notification | null> {
  const [row] = await executor
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  return row ? toNotification(row) : null;
}

/**
 * Marks a single notification as read.
 */
export async function markNotificationReadById(
  notificationId: string,
  executor: DbExecutor = getDb(),
): Promise<Notification | null> {
  const [updated] = await executor
    .update(notifications)
    .set({ readAt: new Date() })
    .where(eq(notifications.id, notificationId))
    .returning();

  return updated ? toNotification(updated) : null;
}

/**
 * Marks all of a user's notifications as read.
 */
export async function markAllNotificationsReadByRecipient(
  recipientId: string,
  executor: DbExecutor = getDb(),
): Promise<void> {
  await executor
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)));
}

/**
 * Inserts a new notification row.
 */
export async function insertNotification(
  input: {
    recipientId: string;
    projectId: string | null;
    taskId: string | null;
    type: NotificationType;
    payload: Record<string, unknown>;
  },
  executor: DbExecutor = getDb(),
): Promise<Notification> {
  const [created] = await executor
    .insert(notifications)
    .values({
      recipientId: input.recipientId,
      projectId: input.projectId,
      taskId: input.taskId,
      type: input.type,
      payload: input.payload,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to insert notification");
  }

  return {
    id: created.id,
    recipientId: created.recipientId,
    projectId: created.projectId,
    taskId: created.taskId,
    type: created.type,
    payload: (created.payload ?? {}) as Record<string, unknown>,
    readAt: created.readAt ? created.readAt.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
  };
}
