import { CreateCommentRequestSchema, UpdateCommentRequestSchema } from "@apm/contracts";
import { Router } from "express";
import {
  authenticate,
  requireCommentDeletePermission,
  requireCommentEditPermission,
  requireProjectMember,
} from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import {
  createComment,
  deleteComment,
  getTaskComments,
  updateComment,
} from "./comments.service.js";

export function createTaskCommentsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/:taskId/comments",
    requireProjectMember("task", "taskId"),
    asyncHandler(async (req, res) => {
      const comments = await getTaskComments(String(req.params.taskId));
      res.status(200).json({ data: { comments } });
    }),
  );

  router.post(
    "/:taskId/comments",
    requireProjectMember("task", "taskId"),
    validateBody(CreateCommentRequestSchema),
    asyncHandler(async (req, res) => {
      const comment = await createComment(String(req.params.taskId), req.user!.id, req.body);
      res.status(201).json({ data: { comment } });
    }),
  );

  return router;
}

export function createCommentsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.patch(
    "/:commentId",
    requireCommentEditPermission("commentId"),
    validateBody(UpdateCommentRequestSchema),
    asyncHandler(async (req, res) => {
      const comment = await updateComment(String(req.params.commentId), req.body);
      res.status(200).json({ data: { comment } });
    }),
  );

  router.delete(
    "/:commentId",
    requireCommentDeletePermission("commentId"),
    asyncHandler(async (req, res) => {
      await deleteComment(String(req.params.commentId));
      res.status(200).json({ data: { deleted: true } });
    }),
  );

  return router;
}
