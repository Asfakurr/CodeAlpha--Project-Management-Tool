import { ERROR_CODES } from "@apm/contracts";
import { and, eq } from "drizzle-orm";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { getDb, type DbExecutor } from "../db/client.js";
import {
  boardColumns,
  boards,
  comments,
  projectMembers,
  projects,
  tasks,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import type { AuthUser, ProjectRole } from "./tokens.js";

export type ResourceType = "project" | "board" | "column" | "task" | "comment";

export interface ProjectContext {
  projectId: string;
  role: ProjectRole;
}

const DEFAULT_PARAM_NAMES: Record<ResourceType, string> = {
  project: "projectId",
  board: "boardId",
  column: "columnId",
  task: "taskId",
  comment: "commentId",
};

const uuidSchema = z.string().uuid();

function extractParamValue(req: Request, paramName: string): unknown {
  const raw = req.params[paramName];
  return Array.isArray(raw) ? raw[0] : raw;
}

function requireAuthenticatedUser(req: Request): AuthUser {
  if (!req.user) {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Authentication required",
    });
  }
  return req.user;
}

/**
 * Validates that a route or resource ID parameter is a well-formed UUID.
 * Throws `400 VALIDATION_ERROR` on malformed IDs rather than letting PostgreSQL fail with 500.
 */
export function parseUuidParam(value: unknown, paramName = "id"): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw AppError.validation(`Invalid UUID for parameter '${paramName}'`, [
      { field: paramName, message: "Must be a valid UUID" },
    ]);
  }
  return parsed.data;
}

/**
 * Resolves the owning `projectId` for any project-scoped resource via server-side DB lookup.
 * Throws `400 VALIDATION_ERROR` on malformed UUIDs and `404 NOT_FOUND` if missing.
 */
export async function resolveProjectIdForResource(
  resourceType: ResourceType,
  resourceId: string,
  executor: DbExecutor = getDb(),
): Promise<string> {
  const validId = parseUuidParam(resourceId, DEFAULT_PARAM_NAMES[resourceType]);

  switch (resourceType) {
    case "project": {
      const [row] = await executor
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, validId))
        .limit(1);
      if (!row) {
        throw AppError.notFound("Project not found");
      }
      return row.id;
    }

    case "board": {
      const [row] = await executor
        .select({ projectId: boards.projectId })
        .from(boards)
        .where(eq(boards.id, validId))
        .limit(1);
      if (!row) {
        throw AppError.notFound("Board not found");
      }
      return row.projectId;
    }

    case "column": {
      const [row] = await executor
        .select({ projectId: boardColumns.projectId })
        .from(boardColumns)
        .where(eq(boardColumns.id, validId))
        .limit(1);
      if (!row) {
        throw AppError.notFound("Column not found");
      }
      return row.projectId;
    }

    case "task": {
      const [row] = await executor
        .select({ projectId: tasks.projectId })
        .from(tasks)
        .where(eq(tasks.id, validId))
        .limit(1);
      if (!row) {
        throw AppError.notFound("Task not found");
      }
      return row.projectId;
    }

    case "comment": {
      const [row] = await executor
        .select({ projectId: tasks.projectId })
        .from(comments)
        .innerJoin(tasks, eq(comments.taskId, tasks.id))
        .where(eq(comments.id, validId))
        .limit(1);
      if (!row) {
        throw AppError.notFound("Comment not found");
      }
      return row.projectId;
    }
  }
}

async function resolveProjectMembership(
  projectId: string,
  userId: string,
  executor: DbExecutor,
): Promise<ProjectContext> {
  const [member] = await executor
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);

  if (!member) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "You do not have access to this project",
    });
  }

  return {
    projectId,
    role: member.role,
  };
}

/**
 * Pure policy check verifying a member's project role is in `allowedRoles`.
 */
export function assertProjectRole(role: ProjectRole, allowedRoles: readonly ProjectRole[]): void {
  if (!allowedRoles.includes(role)) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "Insufficient project role permissions",
    });
  }
}

/**
 * Pure policy check implementing Human ADR-004 task deletion rules:
 * ONLY a project `OWNER` OR the task creator (`task.createdBy === actor.userId`) may delete a task.
 */
export function canDeleteTask(
  actor: { userId: string; role: ProjectRole },
  task: { createdBy: string | null },
): boolean {
  return actor.role === "OWNER" || (task.createdBy !== null && task.createdBy === actor.userId);
}

/**
 * Throws `403 FORBIDDEN` if the actor is not permitted to delete the task.
 */
export function assertCanDeleteTask(
  actor: { userId: string; role: ProjectRole },
  task: { createdBy: string | null },
): void {
  if (!canDeleteTask(actor, task)) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "Only project owners or the task creator can delete this task",
    });
  }
}

/**
 * Pure policy check: only the comment author may edit a comment.
 */
export function canEditComment(
  actor: { userId: string },
  comment: { authorId: string | null },
): boolean {
  return comment.authorId !== null && comment.authorId === actor.userId;
}

/**
 * Throws `403 FORBIDDEN` if the actor is not the comment author.
 */
export function assertCanEditComment(
  actor: { userId: string },
  comment: { authorId: string | null },
): void {
  if (!canEditComment(actor, comment)) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "Only the comment author can edit this comment",
    });
  }
}

/**
 * Pure policy check: a project `OWNER` OR the comment author may delete a comment.
 */
export function canDeleteComment(
  actor: { userId: string; role: ProjectRole },
  comment: { authorId: string | null },
): boolean {
  return (
    actor.role === "OWNER" || (comment.authorId !== null && comment.authorId === actor.userId)
  );
}

/**
 * Throws `403 FORBIDDEN` if the actor is neither a project `OWNER` nor the comment author.
 */
export function assertCanDeleteComment(
  actor: { userId: string; role: ProjectRole },
  comment: { authorId: string | null },
): void {
  if (!canDeleteComment(actor, comment)) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "Only project owners or the comment author can delete this comment",
    });
  }
}

/**
 * Express middleware ensuring `req.user` is a member of the project owning the target resource,
 * attaching `req.projectContext = { projectId, role }`.
 */
export function requireProjectMember(
  resourceType: ResourceType,
  paramName?: string,
  executor?: DbExecutor,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireAuthenticatedUser(req);
      const effectiveParam = paramName ?? DEFAULT_PARAM_NAMES[resourceType];
      const resourceId = parseUuidParam(extractParamValue(req, effectiveParam), effectiveParam);
      const db = executor ?? getDb();
      const projectId = await resolveProjectIdForResource(resourceType, resourceId, db);
      req.projectContext = await resolveProjectMembership(projectId, user.id, db);
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware ensuring `req.user` is a project member with one of `allowedRoles`
 * (e.g., `["OWNER"]` for project/member/column administration).
 */
export function requireProjectRole(
  resourceType: ResourceType,
  allowedRoles: readonly ProjectRole[],
  paramName?: string,
  executor?: DbExecutor,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireAuthenticatedUser(req);
      const effectiveParam = paramName ?? DEFAULT_PARAM_NAMES[resourceType];
      const resourceId = parseUuidParam(extractParamValue(req, effectiveParam), effectiveParam);
      const db = executor ?? getDb();
      const projectId = await resolveProjectIdForResource(resourceType, resourceId, db);
      const context = await resolveProjectMembership(projectId, user.id, db);
      assertProjectRole(context.role, allowedRoles);
      req.projectContext = context;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware enforcing Human ADR-004 task deletion authorization:
 * project `OWNER` OR `task.createdBy === req.user.id`.
 */
export function requireTaskDeletePermission(
  paramName = "taskId",
  executor?: DbExecutor,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireAuthenticatedUser(req);
      const taskId = parseUuidParam(extractParamValue(req, paramName), paramName);
      const db = executor ?? getDb();

      const [taskRow] = await db
        .select({
          id: tasks.id,
          projectId: tasks.projectId,
          createdBy: tasks.createdBy,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!taskRow) {
        throw AppError.notFound("Task not found");
      }

      const context = await resolveProjectMembership(taskRow.projectId, user.id, db);
      assertCanDeleteTask(
        { userId: user.id, role: context.role },
        { createdBy: taskRow.createdBy },
      );
      req.projectContext = context;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware enforcing comment edit authorization:
 * active project membership AND `comment.authorId === req.user.id`.
 */
export function requireCommentEditPermission(
  paramName = "commentId",
  executor?: DbExecutor,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireAuthenticatedUser(req);
      const commentId = parseUuidParam(extractParamValue(req, paramName), paramName);
      const db = executor ?? getDb();

      const [commentRow] = await db
        .select({
          id: comments.id,
          authorId: comments.authorId,
          projectId: tasks.projectId,
        })
        .from(comments)
        .innerJoin(tasks, eq(comments.taskId, tasks.id))
        .where(eq(comments.id, commentId))
        .limit(1);

      if (!commentRow) {
        throw AppError.notFound("Comment not found");
      }

      const context = await resolveProjectMembership(commentRow.projectId, user.id, db);
      assertCanEditComment({ userId: user.id }, { authorId: commentRow.authorId });
      req.projectContext = context;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware enforcing comment delete authorization:
 * project `OWNER` OR `comment.authorId === req.user.id` after project membership check.
 */
export function requireCommentDeletePermission(
  paramName = "commentId",
  executor?: DbExecutor,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireAuthenticatedUser(req);
      const commentId = parseUuidParam(extractParamValue(req, paramName), paramName);
      const db = executor ?? getDb();

      const [commentRow] = await db
        .select({
          id: comments.id,
          authorId: comments.authorId,
          projectId: tasks.projectId,
        })
        .from(comments)
        .innerJoin(tasks, eq(comments.taskId, tasks.id))
        .where(eq(comments.id, commentId))
        .limit(1);

      if (!commentRow) {
        throw AppError.notFound("Comment not found");
      }

      const context = await resolveProjectMembership(commentRow.projectId, user.id, db);
      assertCanDeleteComment(
        { userId: user.id, role: context.role },
        { authorId: commentRow.authorId },
      );
      req.projectContext = context;
      next();
    } catch (err) {
      next(err);
    }
  };
}
