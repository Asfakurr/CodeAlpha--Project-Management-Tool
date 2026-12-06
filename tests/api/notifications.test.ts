import { ERROR_CODES, NotificationListResponseSchema } from "@apm/contracts";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/api/src/app.js";
import { loginUser, type AuthSessionResult } from "../../apps/api/src/auth/index.js";
import { getDb } from "../../apps/api/src/db/client.js";
import { seedDatabase, type SeedSummary } from "../../apps/api/src/db/seed.js";
import { boards } from "../../apps/api/src/db/schema.js";
import { eq } from "drizzle-orm";
import {
  TEST_CORS_ORIGIN,
  closeAllDbPools,
  configureTestEnv,
  restoreTestEnv,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

interface AuthContext {
  session: AuthSessionResult;
  cookieHeader: string;
}

function toAuthContext(session: AuthSessionResult): AuthContext {
  return {
    session,
    cookieHeader: `apm_access=${session.accessToken}; apm_csrf=${session.csrfToken}`,
  };
}

function authHeaders(context: AuthContext): Record<string, string> {
  return {
    Origin: TEST_CORS_ORIGIN,
    Cookie: context.cookieHeader,
    "x-csrf-token": context.session.csrfToken,
  };
}

describe("Wave 3 REST API integration (notifications)", () => {
  let envSnapshot: EnvSnapshot;
  let app: ReturnType<typeof createApp>;
  let seed: SeedSummary;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
    app = createApp();
  });

  beforeEach(async () => {
    await truncateAllTables();
    seed = await seedDatabase(getDb());
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  async function loginAs(email: string): Promise<AuthContext> {
    const session = await loginUser({ email, password: "Password123!" });
    return toAuthContext(session);
  }

  async function getAlphaTodoTaskId(): Promise<string> {
    const boardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, seed.projects.alphaId));
    const boardId = boardRows[0]?.id;
    if (!boardId) {
      throw new Error("Alpha board missing from seed");
    }
    const alice = await loginAs("alice@apm.local");
    const res = await request(app)
      .get(`/api/v1/boards/${boardId}`)
      .set("Cookie", alice.cookieHeader);
    expect(res.status).toBe(200);
    const taskId = (res.body.data.columns[0] as { tasks: Array<{ id: string }> }).tasks[0]?.id;
    if (!taskId) {
      throw new Error("Alpha To Do task missing from seed");
    }
    return taskId;
  }

  async function commentAsAliceOnTodoTask(body: string): Promise<void> {
    const alice = await loginAs("alice@apm.local");
    const taskId = await getAlphaTodoTaskId();
    const res = await request(app)
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set(authHeaders(alice))
      .send({ body });
    expect(res.status).toBe(201);
  }

  it("lists recipient-scoped notifications newest-first and reports the unread count", async () => {
    const bob = await loginAs("bob@apm.local");
    const alice = await loginAs("alice@apm.local");

    const emptyListRes = await request(app)
      .get("/api/v1/notifications")
      .set("Cookie", bob.cookieHeader);
    expect(emptyListRes.status).toBe(200);
    const emptyList = NotificationListResponseSchema.parse(emptyListRes.body.data);
    expect(emptyList.notifications).toHaveLength(0);

    await commentAsAliceOnTodoTask("First notification-triggering comment");
    await commentAsAliceOnTodoTask("Second notification-triggering comment");

    const listRes = await request(app).get("/api/v1/notifications").set("Cookie", bob.cookieHeader);
    expect(listRes.status).toBe(200);
    const list = NotificationListResponseSchema.parse(listRes.body.data);
    expect(list.notifications).toHaveLength(2);
    for (const notification of list.notifications) {
      expect(notification.recipientId).toBe(seed.users.bobId);
      expect(notification.type).toBe("COMMENT_ADDED");
      expect(notification.readAt).toBeNull();
    }
    const [newest, oldest] = list.notifications;
    expect(new Date(newest!.createdAt).getTime()).toBeGreaterThanOrEqual(
      new Date(oldest!.createdAt).getTime(),
    );

    // The comment author receives no notification.
    const authorListRes = await request(app)
      .get("/api/v1/notifications")
      .set("Cookie", alice.cookieHeader);
    expect(authorListRes.status).toBe(200);
    expect(
      NotificationListResponseSchema.parse(authorListRes.body.data).notifications,
    ).toHaveLength(0);

    const unreadRes = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Cookie", bob.cookieHeader);
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.data.unreadCount).toBe(2);
  });

  it("marks a single notification read for the recipient and enforces ownership", async () => {
    const bob = await loginAs("bob@apm.local");
    const alice = await loginAs("alice@apm.local");
    await commentAsAliceOnTodoTask("Notification for read-single test");

    const listRes = await request(app).get("/api/v1/notifications").set("Cookie", bob.cookieHeader);
    const notificationId = NotificationListResponseSchema.parse(listRes.body.data).notifications[0]!
      .id;

    // Non-recipient cannot mark it read.
    const forbiddenRes = await request(app)
      .post("/api/v1/notifications/read")
      .set(authHeaders(alice))
      .send({ notificationId });
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    // Unknown notification -> 404.
    const notFoundRes = await request(app)
      .post("/api/v1/notifications/read")
      .set(authHeaders(bob))
      .send({ notificationId: "00000000-0000-4000-8000-000000000000" });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe(ERROR_CODES.NOT_FOUND);

    // Invalid payload -> 400.
    const invalidRes = await request(app)
      .post("/api/v1/notifications/read")
      .set(authHeaders(bob))
      .send({ notificationId: "not-a-uuid" });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);

    // Recipient marks it read.
    const readRes = await request(app)
      .post("/api/v1/notifications/read")
      .set(authHeaders(bob))
      .send({ notificationId });
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.notification.id).toBe(notificationId);
    expect(readRes.body.data.notification.readAt).not.toBeNull();

    const unreadRes = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Cookie", bob.cookieHeader);
    expect(unreadRes.body.data.unreadCount).toBe(0);
  });

  it("marks all recipient notifications read and returns the remaining unread count", async () => {
    const bob = await loginAs("bob@apm.local");
    await commentAsAliceOnTodoTask("Bulk read comment one");
    await commentAsAliceOnTodoTask("Bulk read comment two");

    const before = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Cookie", bob.cookieHeader);
    expect(before.body.data.unreadCount).toBe(2);

    const readAllRes = await request(app)
      .post("/api/v1/notifications/read/all")
      .set(authHeaders(bob))
      .send({});
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.data.unreadCount).toBe(0);

    const after = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Cookie", bob.cookieHeader);
    expect(after.body.data.unreadCount).toBe(0);
  });

  it("rejects unauthenticated access to every notification route", async () => {
    const listRes = await request(app).get("/api/v1/notifications");
    expect(listRes.status).toBe(401);
    expect(listRes.body.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);

    const unreadRes = await request(app).get("/api/v1/notifications/unread-count");
    expect(unreadRes.status).toBe(401);

    const readRes = await request(app)
      .post("/api/v1/notifications/read")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({ notificationId: "00000000-0000-4000-8000-000000000000" });
    expect(readRes.status).toBe(401);

    const readAllRes = await request(app)
      .post("/api/v1/notifications/read/all")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({});
    expect(readAllRes.status).toBe(401);
  });
});
