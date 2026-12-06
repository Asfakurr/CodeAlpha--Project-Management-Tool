import {
  CreateTaskRequestSchema,
  MoveTaskRequestSchema,
  SetTaskAssigneesRequestSchema,
  UpdateTaskRequestSchema,
} from "@apm/contracts";
import { Router } from "express";
import {
  authenticate,
  requireProjectMember,
  requireTaskDeletePermission,
} from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import {
  createTask,
  deleteTask,
  getTaskById,
  moveTask,
  setTaskAssignees,
  updateTask,
} from "./tasks.service.js";

export function createColumnTasksRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.post(
    "/:columnId/tasks",
    requireProjectMember("column", "columnId"),
    validateBody(CreateTaskRequestSchema),
    asyncHandler(async (req, res) => {
      const task = await createTask(
        String(req.params.columnId),
        req.projectContext!.projectId,
        req.user!.id,
        req.body,
      );
      res.status(201).json({ data: { task } });
    }),
  );

  return router;
}

export function createTasksRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/:taskId",
    requireProjectMember("task", "taskId"),
    asyncHandler(async (req, res) => {
      const task = await getTaskById(String(req.params.taskId));
      res.status(200).json({ data: { task } });
    }),
  );

  router.patch(
    "/:taskId",
    requireProjectMember("task", "taskId"),
    validateBody(UpdateTaskRequestSchema),
    asyncHandler(async (req, res) => {
      const task = await updateTask(String(req.params.taskId), req.body);
      res.status(200).json({ data: { task } });
    }),
  );

  router.delete(
    "/:taskId",
    requireTaskDeletePermission("taskId"),
    asyncHandler(async (req, res) => {
      await deleteTask(String(req.params.taskId));
      res.status(200).json({ data: { deleted: true } });
    }),
  );

  router.patch(
    "/:taskId/move",
    requireProjectMember("task", "taskId"),
    validateBody(MoveTaskRequestSchema),
    asyncHandler(async (req, res) => {
      const task = await moveTask(
        String(req.params.taskId),
        req.projectContext!.projectId,
        req.body,
      );
      res.status(200).json({ data: { task } });
    }),
  );

  router.put(
    "/:taskId/assignees",
    requireProjectMember("task", "taskId"),
    validateBody(SetTaskAssigneesRequestSchema),
    asyncHandler(async (req, res) => {
      const task = await setTaskAssignees(
        String(req.params.taskId),
        req.projectContext!.projectId,
        req.user!.id,
        req.body,
      );
      res.status(200).json({ data: { task } });
    }),
  );

  return router;
}
