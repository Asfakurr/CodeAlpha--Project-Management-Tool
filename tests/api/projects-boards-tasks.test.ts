import { ERROR_CODES } from "@apm/contracts";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/api/src/app.js";
import {
  TEST_CORS_ORIGIN,
  closeAllDbPools,
  configureTestEnv,
  restoreTestEnv,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

function extractCookieHeader(cookies: string[] | string | undefined): {
  cookieHeader: string;
  csrfToken: string;
} {
  const rawList = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  const pairs: string[] = [];
  let csrfToken = "";
  for (const raw of rawList) {
    const first = raw.split(";")[0]?.trim() ?? "";
    const eqIdx = first.indexOf("=");
    if (eqIdx > 0) {
      const name = first.slice(0, eqIdx);
      const val = first.slice(eqIdx + 1);
      pairs.push(`${name}=${val}`);
      if (name === "apm_csrf") {
        csrfToken = decodeURIComponent(val);
      }
    }
  }
  return { cookieHeader: pairs.join("; "), csrfToken };
}

async function registerSession(
  app: ReturnType<typeof createApp>,
  user: { name: string; email: string; password: string },
) {
  const res = await request(app)
    .post("/api/v1/auth/register")
    .set("Origin", TEST_CORS_ORIGIN)
    .send(user);
  expect(res.status).toBe(201);
  const { cookieHeader, csrfToken } = extractCookieHeader(res.headers["set-cookie"]);
  return {
    userId: res.body.data.user.id as string,
    cookieHeader,
    csrfToken,
  };
}

describe("Wave 2 REST API Integration (Projects, Boards, Columns, Tasks, Comments)", () => {
  let envSnapshot: EnvSnapshot;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
    app = createApp();
  });

  beforeEach(async () => {
    await truncateAllTables();
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("supports full project -> default board -> task -> move -> assignee -> comment -> member cleanup flow", async () => {
    const owner = await registerSession(app, {
      name: "Alice Owner",
      email: "alice@example.com",
      password: "Password123!",
    });
    const member = await registerSession(app, {
      name: "Bob Member",
      email: "bob@example.com",
      password: "Password123!",
    });

    // User search & profile update
    const searchRes = await request(app)
      .get("/api/v1/users/search?q=bob")
      .set("Cookie", owner.cookieHeader);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.users).toHaveLength(1);
    expect(searchRes.body.data.users[0].email).toBe("bob@example.com");

    const mePatchRes = await request(app)
      .patch("/api/v1/users/me")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ name: "Alice Lead" });
    expect(mePatchRes.status).toBe(200);
    expect(mePatchRes.body.data.user.name).toBe("Alice Lead");

    // Create project -> creates default board + 3 columns transactionally
    const createProjRes = await request(app)
      .post("/api/v1/projects")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ name: "Apollo MVP", description: "Wave 2 board" });
    expect(createProjRes.status).toBe(201);
    const projectId = createProjRes.body.data.project.id as string;
    const defaultBoardId = createProjRes.body.data.project.defaultBoardId as string;
    expect(defaultBoardId).toBeTruthy();

    // Add member
    const addMemberRes = await request(app)
      .post(`/api/v1/projects/${projectId}/members`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ email: "bob@example.com", role: "MEMBER" });
    expect(addMemberRes.status).toBe(201);

    // Fetch board detail -> 3 default columns
    const boardRes = await request(app)
      .get(`/api/v1/boards/${defaultBoardId}`)
      .set("Cookie", member.cookieHeader);
    expect(boardRes.status).toBe(200);
    expect(boardRes.body.data.role).toBe("MEMBER");
    const columns = boardRes.body.data.columns as Array<{ id: string; title: string }>;
    expect(columns.map((c) => c.title)).toEqual(["To Do", "In Progress", "Done"]);
    const todoColId = columns[0]!.id;
    const inProgressColId = columns[1]!.id;

    // Create 2 tasks in To Do
    const t1Res = await request(app)
      .post(`/api/v1/columns/${todoColId}/tasks`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ title: "Task One", priority: "HIGH" });
    expect(t1Res.status).toBe(201);
    const task1Id = t1Res.body.data.task.id as string;

    const t2Res = await request(app)
      .post(`/api/v1/columns/${todoColId}/tasks`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ title: "Task Two", priority: "LOW" });
    expect(t2Res.status).toBe(201);
    const task2Id = t2Res.body.data.task.id as string;

    // Move Task One to In Progress & reorder Task Two
    const moveRes = await request(app)
      .patch(`/api/v1/tasks/${task1Id}/move`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ targetColumnId: inProgressColId, position: 0 });
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.data.task.columnId).toBe(inProgressColId);

    // Assign Bob to Task Two
    const assignRes = await request(app)
      .put(`/api/v1/tasks/${task2Id}/assignees`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ userIds: [member.userId, member.userId] });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.task.assignees).toHaveLength(1);
    expect(assignRes.body.data.task.assignees[0].id).toBe(member.userId);

    // Comment CRUD
    const commentCreateRes = await request(app)
      .post(`/api/v1/tasks/${task2Id}/comments`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ body: "Initial update" });
    expect(commentCreateRes.status).toBe(201);
    const commentId = commentCreateRes.body.data.comment.id as string;

    const commentPatchRes = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set(
        "x-csrf-token",
        owner.csrfToken === member.csrfToken ? owner.csrfToken : member.csrfToken,
      )
      .send({ body: "Edited update" });
    expect(commentPatchRes.status).toBe(200);
    expect(commentPatchRes.body.data.comment.body).toBe("Edited update");

    // Remove Bob -> cleans up Bob's task assignments in this project
    const removeMemberRes = await request(app)
      .delete(`/api/v1/projects/${projectId}/members/${member.userId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken);
    expect(removeMemberRes.status).toBe(200);

    const taskAfterRemoval = await request(app)
      .get(`/api/v1/tasks/${task2Id}`)
      .set("Cookie", owner.cookieHeader);
    expect(taskAfterRemoval.status).toBe(200);
    expect(taskAfterRemoval.body.data.task.assignees).toEqual([]);

    // Invalid UUID returns 400 VALIDATION_ERROR
    const badUuidRes = await request(app)
      .get("/api/v1/projects/not-a-uuid")
      .set("Cookie", owner.cookieHeader);
    expect(badUuidRes.status).toBe(400);
    expect(badUuidRes.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });
});
