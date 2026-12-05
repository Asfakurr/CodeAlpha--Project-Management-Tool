import {
  ERROR_CODES,
  type AddProjectMemberRequest,
  type CreateProjectRequest,
  type Project,
  type ProjectDetail,
  type ProjectMember,
  type ProjectRole,
  type ProjectSummary,
  type UpdateProjectMemberRoleRequest,
  type UpdateProjectRequest,
} from "@apm/contracts";
import { withTransaction } from "../../db/client.js";
import { AppError } from "../../lib/errors.js";
import { realtimeGateway } from "../../realtime/index.js";
import { createNotification } from "../notifications/notifications.service.js";
import {
  countProjectOwners,
  createProjectWithDefaults,
  deleteProjectById,
  findProjectById,
  findProjectMember,
  findUserByEmailLower,
  insertProjectMember,
  listProjectBoards,
  listProjectMembers,
  listUserProjects,
  removeProjectMemberAndAssignments,
  updateProjectById,
  updateProjectMemberRole,
} from "./projects.repository.js";

export async function getUserProjects(userId: string): Promise<ProjectSummary[]> {
  return listUserProjects(userId);
}

export async function createProject(
  ownerId: string,
  input: CreateProjectRequest,
): Promise<ProjectSummary> {
  return createProjectWithDefaults({
    ownerId,
    name: input.name,
    description: input.description ?? null,
  });
}

export async function getProjectDetail(
  projectId: string,
  role: ProjectRole,
): Promise<ProjectDetail> {
  const [project, members, boards] = await Promise.all([
    findProjectById(projectId),
    listProjectMembers(projectId),
    listProjectBoards(projectId),
  ]);

  if (!project) {
    throw AppError.notFound("Project not found");
  }

  return { project, role, members, boards };
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectRequest,
): Promise<Project> {
  const updated = await updateProjectById(projectId, input);
  if (!updated) {
    throw AppError.notFound("Project not found");
  }
  return updated;
}

export async function deleteProject(projectId: string): Promise<void> {
  const deleted = await deleteProjectById(projectId);
  if (!deleted) {
    throw AppError.notFound("Project not found");
  }
}

export async function getMembers(projectId: string): Promise<ProjectMember[]> {
  return listProjectMembers(projectId);
}

export async function addMember(
  projectId: string,
  input: AddProjectMemberRequest,
): Promise<ProjectMember> {
  const targetUser = await findUserByEmailLower(input.email);
  if (!targetUser) {
    throw AppError.notFound("User with that email was not found");
  }

  const existing = await findProjectMember(projectId, targetUser.id);
  if (existing) {
    throw new AppError({
      code: ERROR_CODES.CONFLICT,
      statusCode: 409,
      message: "User is already a member of this project",
    });
  }

  const member = await insertProjectMember({
    projectId,
    userId: targetUser.id,
    role: input.role,
  });

  const notification = await createNotification({
    recipientId: member.userId,
    projectId,
    taskId: null,
    type: "MEMBER_ADDED",
    payload: { projectId, memberId: member.userId, role: member.role },
  });
  await realtimeGateway.emitNotificationCreated(notification);

  return member;
}

export async function changeMemberRole(
  projectId: string,
  targetUserId: string,
  input: UpdateProjectMemberRoleRequest,
): Promise<ProjectMember> {
  return withTransaction(async (tx) => {
    const existing = await findProjectMember(projectId, targetUserId, tx);
    if (!existing) {
      throw AppError.notFound("Project member not found");
    }

    if (existing.role === "OWNER" && input.role !== "OWNER") {
      const ownerCount = await countProjectOwners(projectId, tx);
      if (ownerCount <= 1) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT,
          statusCode: 409,
          message: "Cannot demote the last project OWNER",
        });
      }
    }

    const updated = await updateProjectMemberRole(projectId, targetUserId, input.role, tx);
    if (!updated) {
      throw AppError.notFound("Project member not found");
    }
    return updated;
  });
}

export async function removeMember(input: {
  projectId: string;
  actorUserId: string;
  actorRole: ProjectRole;
  targetUserId: string;
}): Promise<void> {
  if (input.actorRole !== "OWNER" && input.actorUserId !== input.targetUserId) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "Only project OWNERs can remove other members",
    });
  }

  await withTransaction(async (tx) => {
    const existing = await findProjectMember(input.projectId, input.targetUserId, tx);
    if (!existing) {
      throw AppError.notFound("Project member not found");
    }

    if (existing.role === "OWNER") {
      const ownerCount = await countProjectOwners(input.projectId, tx);
      if (ownerCount <= 1) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT,
          statusCode: 409,
          message: "Cannot remove the last project OWNER",
        });
      }
    }

    await removeProjectMemberAndAssignments(input.projectId, input.targetUserId, tx);
  });

  await realtimeGateway.emitMemberRemoved(input.projectId, input.targetUserId);
}
