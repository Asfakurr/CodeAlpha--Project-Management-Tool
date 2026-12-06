import type {
  BoardSummary,
  Project,
  ProjectMember,
  ProjectRole,
  ProjectSummary,
} from "@apm/contracts";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTransaction, type DbExecutor } from "../../db/client.js";
import {
  boardColumns,
  boards,
  projectMembers,
  projects,
  taskAssignments,
  tasks,
  users,
} from "../../db/schema.js";
import { toUserSummary } from "../users/users.repository.js";

function toProject(row: typeof projects.$inferSelect): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    ownerId: row.ownerId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toBoardSummary(row: typeof boards.$inferSelect): BoardSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listUserProjects(userId: string): Promise<ProjectSummary[]> {
  const db = getDb();
  const memberships = await db
    .select({
      project: projects,
      role: projectMembers.role,
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .where(eq(projectMembers.userId, userId))
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt));

  if (memberships.length === 0) {
    return [];
  }

  const projectIds = memberships.map((m) => m.project.id);

  const [memberCounts, boardRows] = await Promise.all([
    db
      .select({
        projectId: projectMembers.projectId,
        memberCount: count(projectMembers.userId),
      })
      .from(projectMembers)
      .where(inArray(projectMembers.projectId, projectIds))
      .groupBy(projectMembers.projectId),
    db
      .select({
        id: boards.id,
        projectId: boards.projectId,
      })
      .from(boards)
      .where(inArray(boards.projectId, projectIds))
      .orderBy(asc(boards.position), asc(boards.createdAt)),
  ]);

  const countByProject = new Map(memberCounts.map((c) => [c.projectId, Number(c.memberCount)]));
  const defaultBoardByProject = new Map<string, string>();
  for (const board of boardRows) {
    if (!defaultBoardByProject.has(board.projectId)) {
      defaultBoardByProject.set(board.projectId, board.id);
    }
  }

  return memberships.map(({ project, role }) => ({
    ...toProject(project),
    role,
    defaultBoardId: defaultBoardByProject.get(project.id) ?? null,
    memberCount: countByProject.get(project.id) ?? 1,
  }));
}

export async function createProjectWithDefaults(input: {
  ownerId: string;
  name: string;
  description?: string | null;
}): Promise<ProjectSummary> {
  return withTransaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        name: input.name,
        description: input.description ?? null,
        ownerId: input.ownerId,
      })
      .returning();
    if (!project) {
      throw new Error("Failed to insert project");
    }

    await tx.insert(projectMembers).values({
      projectId: project.id,
      userId: input.ownerId,
      role: "OWNER",
    });

    const [defaultBoard] = await tx
      .insert(boards)
      .values({
        projectId: project.id,
        name: "Main Board",
        position: 0,
      })
      .returning();
    if (!defaultBoard) {
      throw new Error("Failed to insert default board");
    }

    await tx.insert(boardColumns).values([
      { boardId: defaultBoard.id, projectId: project.id, title: "To Do", position: 0 },
      { boardId: defaultBoard.id, projectId: project.id, title: "In Progress", position: 1000 },
      { boardId: defaultBoard.id, projectId: project.id, title: "Done", position: 2000 },
    ]);

    return {
      ...toProject(project),
      role: "OWNER",
      defaultBoardId: defaultBoard.id,
      memberCount: 1,
    };
  });
}

export async function findProjectById(projectId: string): Promise<Project | null> {
  const [row] = await getDb().select().from(projects).where(eq(projects.id, projectId)).limit(1);
  return row ? toProject(row) : null;
}

export async function updateProjectById(
  projectId: string,
  patch: { name?: string; description?: string | null },
): Promise<Project | null> {
  const [updated] = await getDb()
    .update(projects)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
    })
    .where(eq(projects.id, projectId))
    .returning();

  return updated ? toProject(updated) : null;
}

export async function deleteProjectById(projectId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(projects)
    .where(eq(projects.id, projectId))
    .returning({ id: projects.id });
  return deleted.length > 0;
}

export async function listProjectMembers(
  projectId: string,
  executor: DbExecutor = getDb(),
): Promise<ProjectMember[]> {
  const rows = await executor
    .select({
      userId: projectMembers.userId,
      role: projectMembers.role,
      joinedAt: projectMembers.joinedAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(asc(projectMembers.joinedAt));

  return rows.map((row) => ({
    userId: row.userId,
    role: row.role,
    joinedAt: row.joinedAt.toISOString(),
    user: toUserSummary(row.user),
  }));
}

export async function listProjectBoards(
  projectId: string,
  executor: DbExecutor = getDb(),
): Promise<BoardSummary[]> {
  const rows = await executor
    .select()
    .from(boards)
    .where(eq(boards.projectId, projectId))
    .orderBy(asc(boards.position), asc(boards.createdAt));
  return rows.map(toBoardSummary);
}

export async function findUserByEmailLower(email: string) {
  const normalized = email.trim().toLowerCase();
  const [user] = await getDb()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(sql`lower(${users.email})`, normalized))
    .limit(1);
  return user ?? null;
}

export async function findProjectMember(
  projectId: string,
  userId: string,
  executor: DbExecutor = getDb(),
): Promise<ProjectMember | null> {
  const [row] = await executor
    .select({
      userId: projectMembers.userId,
      role: projectMembers.role,
      joinedAt: projectMembers.joinedAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);

  return row
    ? {
        userId: row.userId,
        role: row.role,
        joinedAt: row.joinedAt.toISOString(),
        user: toUserSummary(row.user),
      }
    : null;
}

export async function insertProjectMember(input: {
  projectId: string;
  userId: string;
  role: ProjectRole;
}): Promise<ProjectMember> {
  await getDb().insert(projectMembers).values({
    projectId: input.projectId,
    userId: input.userId,
    role: input.role,
  });
  const created = await findProjectMember(input.projectId, input.userId);
  if (!created) {
    throw new Error("Failed to reload inserted project member");
  }
  return created;
}

export async function countProjectOwners(
  projectId: string,
  executor: DbExecutor = getDb(),
): Promise<number> {
  const [row] = await executor
    .select({ ownerCount: count(projectMembers.userId) })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, "OWNER")));
  return Number(row?.ownerCount ?? 0);
}

export async function updateProjectMemberRole(
  projectId: string,
  userId: string,
  role: ProjectRole,
  executor: DbExecutor = getDb(),
): Promise<ProjectMember | null> {
  await executor
    .update(projectMembers)
    .set({ role })
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return findProjectMember(projectId, userId, executor);
}

export async function removeProjectMemberAndAssignments(
  projectId: string,
  userId: string,
  executor: DbExecutor,
): Promise<void> {
  const projectTaskRows = await executor
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.projectId, projectId));
  const projectTaskIds = projectTaskRows.map((t) => t.id);

  if (projectTaskIds.length > 0) {
    await executor
      .delete(taskAssignments)
      .where(
        and(eq(taskAssignments.userId, userId), inArray(taskAssignments.taskId, projectTaskIds)),
      );
  }

  await executor
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
}
