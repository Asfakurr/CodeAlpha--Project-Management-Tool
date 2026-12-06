import { MarkNotificationReadRequestSchema } from "@apm/contracts";
import { Router } from "express";
import { authenticate } from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications.service.js";

/**
 * Constructs the Wave 3 notifications router (`/api/v1/notifications`).
 * All routes are authenticated and recipient-scoped.
 */
export function createNotificationsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const notifications = await listNotifications(req.user!.id);
      res.status(200).json({ data: { notifications } });
    }),
  );

  router.get(
    "/unread-count",
    asyncHandler(async (req, res) => {
      const unreadCount = await getUnreadCount(req.user!.id);
      res.status(200).json({ data: { unreadCount } });
    }),
  );

  router.post(
    "/read",
    validateBody(MarkNotificationReadRequestSchema),
    asyncHandler(async (req, res) => {
      const notification = await markNotificationRead(req.user!.id, req.body.notificationId);
      res.status(200).json({ data: { notification } });
    }),
  );

  router.post(
    "/read/all",
    asyncHandler(async (req, res) => {
      const { unreadCount } = await markAllNotificationsRead(req.user!.id);
      res.status(200).json({ data: { unreadCount } });
    }),
  );

  return router;
}
