import {
  AddProjectMemberRequestSchema,
  CreateProjectRequestSchema,
  UpdateProjectMemberRoleRequestSchema,
  UpdateProjectRequestSchema,
} from "@apm/contracts";
import { Router } from "express";
import {
  authenticate,
  parseUuidParam,
  requireProjectMember,
  requireProjectRole,
} from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import {
  addMember,
  changeMemberRole,
  createProject,
  deleteProject,
  getMembers,
  getProjectDetail,
  getUserProjects,
  removeMember,
  updateProject,
} from "./projects.service.js";

export function createProjectsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const projects = await getUserProjects(req.user!.id);
      res.status(200).json({ data: { projects } });
    }),
  );

  router.post(
    "/",
    validateBody(CreateProjectRequestSchema),
    asyncHandler(async (req, res) => {
      const project = await createProject(req.user!.id, req.body);
      res.status(201).json({ data: { project } });
    }),
  );

  router.get(
    "/:projectId",
    requireProjectMember("project", "projectId"),
    asyncHandler(async (req, res) => {
      const detail = await getProjectDetail(
        req.projectContext!.projectId,
        req.projectContext!.role,
      );
      res.status(200).json({ data: detail });
    }),
  );

  router.patch(
    "/:projectId",
    requireProjectRole("project", ["OWNER"], "projectId"),
    validateBody(UpdateProjectRequestSchema),
    asyncHandler(async (req, res) => {
      const project = await updateProject(req.projectContext!.projectId, req.body);
      res.status(200).json({ data: { project } });
    }),
  );

  router.delete(
    "/:projectId",
    requireProjectRole("project", ["OWNER"], "projectId"),
    asyncHandler(async (req, res) => {
      await deleteProject(req.projectContext!.projectId);
      res.status(200).json({ data: { deleted: true } });
    }),
  );

  router.get(
    "/:projectId/members",
    requireProjectMember("project", "projectId"),
    asyncHandler(async (req, res) => {
      const members = await getMembers(req.projectContext!.projectId);
      res.status(200).json({ data: { members } });
    }),
  );

  router.post(
    "/:projectId/members",
    requireProjectRole("project", ["OWNER"], "projectId"),
    validateBody(AddProjectMemberRequestSchema),
    asyncHandler(async (req, res) => {
      const member = await addMember(req.projectContext!.projectId, req.body);
      res.status(201).json({ data: { member } });
    }),
  );

  router.patch(
    "/:projectId/members/:userId",
    requireProjectRole("project", ["OWNER"], "projectId"),
    validateBody(UpdateProjectMemberRoleRequestSchema),
    asyncHandler(async (req, res) => {
      const targetUserId = parseUuidParam(req.params.userId, "userId");
      const member = await changeMemberRole(req.projectContext!.projectId, targetUserId, req.body);
      res.status(200).json({ data: { member } });
    }),
  );

  router.delete(
    "/:projectId/members/:userId",
    requireProjectMember("project", "projectId"),
    asyncHandler(async (req, res) => {
      const targetUserId = parseUuidParam(req.params.userId, "userId");
      await removeMember({
        projectId: req.projectContext!.projectId,
        actorUserId: req.user!.id,
        actorRole: req.projectContext!.role,
        targetUserId,
      });
      res.status(200).json({ data: { removed: true } });
    }),
  );

  return router;
}
