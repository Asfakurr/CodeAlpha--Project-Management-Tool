import {
  CreateBoardRequestSchema,
  CreateColumnRequestSchema,
  UpdateBoardRequestSchema,
  UpdateColumnRequestSchema,
} from "@apm/contracts";
import { Router } from "express";
import { authenticate, requireProjectMember, requireProjectRole } from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import {
  createBoard,
  createColumn,
  deleteBoard,
  deleteColumn,
  getBoardDetail,
  getProjectBoards,
  updateBoard,
  updateColumn,
} from "./boards.service.js";

export function createProjectBoardsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/:projectId/boards",
    requireProjectMember("project", "projectId"),
    asyncHandler(async (req, res) => {
      const boards = await getProjectBoards(req.projectContext!.projectId);
      res.status(200).json({ data: { boards } });
    }),
  );

  router.post(
    "/:projectId/boards",
    requireProjectRole("project", ["OWNER"], "projectId"),
    validateBody(CreateBoardRequestSchema),
    asyncHandler(async (req, res) => {
      const board = await createBoard(req.projectContext!.projectId, req.body);
      res.status(201).json({ data: { board } });
    }),
  );

  return router;
}

export function createBoardsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/:boardId",
    requireProjectMember("board", "boardId"),
    asyncHandler(async (req, res) => {
      const detail = await getBoardDetail(String(req.params.boardId), req.projectContext!.role);
      res.status(200).json({ data: detail });
    }),
  );

  router.patch(
    "/:boardId",
    requireProjectRole("board", ["OWNER"], "boardId"),
    validateBody(UpdateBoardRequestSchema),
    asyncHandler(async (req, res) => {
      const board = await updateBoard(String(req.params.boardId), req.body);
      res.status(200).json({ data: { board } });
    }),
  );

  router.delete(
    "/:boardId",
    requireProjectRole("board", ["OWNER"], "boardId"),
    asyncHandler(async (req, res) => {
      await deleteBoard(String(req.params.boardId));
      res.status(200).json({ data: { deleted: true } });
    }),
  );

  router.post(
    "/:boardId/columns",
    requireProjectRole("board", ["OWNER"], "boardId"),
    validateBody(CreateColumnRequestSchema),
    asyncHandler(async (req, res) => {
      const column = await createColumn(
        String(req.params.boardId),
        req.projectContext!.projectId,
        req.body,
      );
      res.status(201).json({ data: { column } });
    }),
  );

  return router;
}

export function createColumnsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.patch(
    "/:columnId",
    requireProjectRole("column", ["OWNER"], "columnId"),
    validateBody(UpdateColumnRequestSchema),
    asyncHandler(async (req, res) => {
      const column = await updateColumn(String(req.params.columnId), req.body);
      res.status(200).json({ data: { column } });
    }),
  );

  router.delete(
    "/:columnId",
    requireProjectRole("column", ["OWNER"], "columnId"),
    asyncHandler(async (req, res) => {
      await deleteColumn(String(req.params.columnId));
      res.status(200).json({ data: { deleted: true } });
    }),
  );

  return router;
}
