import { pathToFileURL } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import { closeDbPool, getDb, type DbExecutor } from "./client.js";
import {
  boardColumns,
  boards,
  comments,
  projectMembers,
  projects,
  taskAssignments,
  tasks,
  users,
} from "./schema.js";

export const DEFAULT_SEED_PASSWORD = "Password123!";

export interface SeedSummary {
  users: {
    aliceId: string;
    bobId: string;
    carolId: string;
  };
  projects: {
    alphaId: string;
    betaId: string;
  };
}

async function ensureUser(
  db: DbExecutor,
  input: { name: string; email: string; password: string },
): Promise<string> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, normalizedEmail))
    .limit(1);

  if (existing) {
    return existing.id;
  }

  const passwordHash = await hashPassword(input.password);
  const [created] = await db
    .insert(users)
    .values({
      name: input.name,
      email: normalizedEmail,
      passwordHash,
    })
    .returning({ id: users.id });

  if (!created) {
    throw new Error(`Failed to seed user ${normalizedEmail}`);
  }

  return created.id;
}

async function ensureProject(
  db: DbExecutor,
  input: { name: string; description: string; ownerId: string },
): Promise<string> {
  const [existing] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.name, input.name), eq(projects.ownerId, input.ownerId)))
    .limit(1);

  if (existing) {
    return existing.id;
  }

  const [created] = await db
    .insert(projects)
    .values({
      name: input.name,
      description: input.description,
      ownerId: input.ownerId,
    })
    .returning({ id: projects.id });

  if (!created) {
    throw new Error(`Failed to seed project ${input.name}`);
  }

  return created.id;
}

async function ensureProjectMember(
  db: DbExecutor,
  input: { projectId: string; userId: string; role: "OWNER" | "MEMBER" },
): Promise<void> {
  await db
    .insert(projectMembers)
    .values({
      projectId: input.projectId,
      userId: input.userId,
      role: input.role,
    })
    .onConflictDoNothing({
      target: [projectMembers.projectId, projectMembers.userId],
    });
}

async function ensureDefaultBoard(
  db: DbExecutor,
  projectId: string,
  name = "Main Board",
): Promise<string> {
  const [existing] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.projectId, projectId))
    .limit(1);

  if (existing) {
    return existing.id;
  }

  const [created] = await db
    .insert(boards)
    .values({
      projectId,
      name,
      position: 1000,
    })
    .returning({ id: boards.id });

  if (!created) {
    throw new Error(`Failed to seed default board for project ${projectId}`);
  }

  return created.id;
}

async function ensureBoardColumns(
  db: DbExecutor,
  boardId: string,
  projectId: string,
): Promise<{ todoId: string; inProgressId: string; doneId: string }> {
  const defaultColumns = [
    { title: "To Do", position: 1000 },
    { title: "In Progress", position: 2000 },
    { title: "Done", position: 3000 },
  ] as const;

  const existingColumns = await db
    .select({ id: boardColumns.id, title: boardColumns.title })
    .from(boardColumns)
    .where(eq(boardColumns.boardId, boardId));

  const idByTitle = new Map<string, string>(
    existingColumns.map((column) => [column.title, column.id]),
  );

  for (const col of defaultColumns) {
    if (!idByTitle.has(col.title)) {
      const [inserted] = await db
        .insert(boardColumns)
        .values({
          boardId,
          projectId,
          title: col.title,
          position: col.position,
        })
        .returning({ id: boardColumns.id, title: boardColumns.title });

      if (!inserted) {
        throw new Error(`Failed to seed column ${col.title}`);
      }
      idByTitle.set(inserted.title, inserted.id);
    }
  }

  const todoId = idByTitle.get("To Do");
  const inProgressId = idByTitle.get("In Progress");
  const doneId = idByTitle.get("Done");

  if (!todoId || !inProgressId || !doneId) {
    throw new Error(`Missing required seeded columns for board ${boardId}`);
  }

  return { todoId, inProgressId, doneId };
}

async function ensureTask(
  db: DbExecutor,
  input: {
    projectId: string;
    columnId: string;
    title: string;
    description: string;
    priority: "LOW" | "MEDIUM" | "HIGH";
    position: number;
    createdBy: string;
  },
): Promise<string> {
  const [existing] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.projectId, input.projectId), eq(tasks.title, input.title)))
    .limit(1);

  if (existing) {
    return existing.id;
  }

  const [created] = await db
    .insert(tasks)
    .values({
      projectId: input.projectId,
      columnId: input.columnId,
      title: input.title,
      description: input.description,
      priority: input.priority,
      position: input.position,
      createdBy: input.createdBy,
    })
    .returning({ id: tasks.id });

  if (!created) {
    throw new Error(`Failed to seed task ${input.title}`);
  }

  return created.id;
}

async function ensureTaskAssignment(
  db: DbExecutor,
  input: { taskId: string; userId: string; assignedBy: string },
): Promise<void> {
  await db
    .insert(taskAssignments)
    .values({
      taskId: input.taskId,
      userId: input.userId,
      assignedBy: input.assignedBy,
    })
    .onConflictDoNothing({
      target: [taskAssignments.taskId, taskAssignments.userId],
    });
}

async function ensureComment(
  db: DbExecutor,
  input: { taskId: string; authorId: string; body: string },
): Promise<void> {
  const [existing] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.taskId, input.taskId), eq(comments.body, input.body)))
    .limit(1);

  if (existing) {
    return;
  }

  await db.insert(comments).values({
    taskId: input.taskId,
    authorId: input.authorId,
    body: input.body,
  });
}

/**
 * Idempotently seeds baseline users, projects, boards, columns, tasks, assignments, and comments.
 */
export async function seedDatabase(db: DbExecutor = getDb()): Promise<SeedSummary> {
  const aliceId = await ensureUser(db, {
    name: "Alice Owner",
    email: "alice@apm.local",
    password: DEFAULT_SEED_PASSWORD,
  });

  const bobId = await ensureUser(db, {
    name: "Bob Member",
    email: "bob@apm.local",
    password: DEFAULT_SEED_PASSWORD,
  });

  const carolId = await ensureUser(db, {
    name: "Carol Outsider",
    email: "carol@apm.local",
    password: DEFAULT_SEED_PASSWORD,
  });

  // Project Alpha: Alice (OWNER), Bob (MEMBER)
  const alphaId = await ensureProject(db, {
    name: "Project Alpha",
    description: "Collaborative workspace for Alice and Bob.",
    ownerId: aliceId,
  });
  await ensureProjectMember(db, { projectId: alphaId, userId: aliceId, role: "OWNER" });
  await ensureProjectMember(db, { projectId: alphaId, userId: bobId, role: "MEMBER" });

  const alphaBoardId = await ensureDefaultBoard(db, alphaId, "Main Board");
  const alphaColumns = await ensureBoardColumns(db, alphaBoardId, alphaId);

  const alphaTask1Id = await ensureTask(db, {
    projectId: alphaId,
    columnId: alphaColumns.todoId,
    title: "Define sprint milestones",
    description: "Outline Wave 1 and Wave 2 delivery milestones for Project Alpha.",
    priority: "HIGH",
    position: 1000,
    createdBy: aliceId,
  });
  await ensureTaskAssignment(db, {
    taskId: alphaTask1Id,
    userId: aliceId,
    assignedBy: aliceId,
  });
  await ensureTaskAssignment(db, {
    taskId: alphaTask1Id,
    userId: bobId,
    assignedBy: aliceId,
  });
  await ensureComment(db, {
    taskId: alphaTask1Id,
    authorId: aliceId,
    body: "Initial milestone draft ready for review.",
  });

  const alphaTask2Id = await ensureTask(db, {
    projectId: alphaId,
    columnId: alphaColumns.inProgressId,
    title: "Build board drag-and-drop prototype",
    description: "Verify gap-indexed card ordering across Kanban columns.",
    priority: "MEDIUM",
    position: 1000,
    createdBy: bobId,
  });
  await ensureTaskAssignment(db, {
    taskId: alphaTask2Id,
    userId: bobId,
    assignedBy: bobId,
  });
  await ensureComment(db, {
    taskId: alphaTask2Id,
    authorId: bobId,
    body: "Working through column transition edge cases.",
  });

  // Project Beta: Carol (OWNER) - isolated from Alice and Bob
  const betaId = await ensureProject(db, {
    name: "Project Beta",
    description: "Isolated workspace owned by Carol for RBAC verification.",
    ownerId: carolId,
  });
  await ensureProjectMember(db, { projectId: betaId, userId: carolId, role: "OWNER" });

  const betaBoardId = await ensureDefaultBoard(db, betaId, "Main Board");
  const betaColumns = await ensureBoardColumns(db, betaBoardId, betaId);

  const betaTask1Id = await ensureTask(db, {
    projectId: betaId,
    columnId: betaColumns.todoId,
    title: "Prepare Beta release checklist",
    description: "Private task visible only to Project Beta members.",
    priority: "LOW",
    position: 1000,
    createdBy: carolId,
  });
  await ensureTaskAssignment(db, {
    taskId: betaTask1Id,
    userId: carolId,
    assignedBy: carolId,
  });

  return {
    users: { aliceId, bobId, carolId },
    projects: { alphaId, betaId },
  };
}

const isDirectExecution =
  typeof process.argv[1] === "string" && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectExecution) {
  seedDatabase()
    .then(async (summary) => {
      console.info("Seed completed:", JSON.stringify(summary));
      await closeDbPool();
    })
    .catch(async (err: unknown) => {
      console.error("Seed failed:", err);
      await closeDbPool();
      process.exitCode = 1;
    });
}
