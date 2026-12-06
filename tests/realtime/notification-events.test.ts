import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Socket as SocketIOClient } from "socket.io-client";
import { eq } from "drizzle-orm";
import request from "supertest";
import {
  loginUser,
  signAccessToken,
  type AuthUser,
  type AuthSessionResult,
} from "../../apps/api/src/auth/index.js";
import { getDb } from "../../apps/api/src/db/client.js";
import { seedDatabase } from "../../apps/api/src/db/seed.js";
import { boards } from "../../apps/api/src/db/schema.js";
import {
  truncateAllTables,
  closeAllDbPools,
  restoreTestEnv,
  type EnvSnapshot,
} from "../helpers/db.js";
import {
  startLiveRealtimeServer,
  stopLiveRealtimeServer,
  connectRealtimeClient,
  joinBoardRoom,
  waitForSocketConnect,
  type LiveRealtimeServer,
} from "./helpers.js";

const TEST_ORIGIN = "http://localhost:5173";
const TEST_PASSWORD = "Password123!";

interface BoardColumn {
  id: string;
  tasks: Array<{ id: string }>;
}

function waitForSocketEvent(
  socket: SocketIOClient,
  event: string,
  timeoutMs = 10000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const handler = (payload: unknown) => {
      cleanup();
      resolve(payload);
    };
    const onAnyHandler = (emittedEvent: string, ...args: unknown[]) => {
      if (emittedEvent === event) {
        handler(args[0]);
      }
    };
    const cleanup = () => {
      socket.off(event, handler);
      socket.offAny(onAnyHandler);
    };
    socket.on(event, handler);
    socket.onAny(onAnyHandler);
    setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for realtime event ${event}`));
    }, timeoutMs);
  });
}

function waitForNoEvent(socket: SocketIOClient, event: string, windowMs = 1500): Promise<void> {
  return new Promise((resolve, reject) => {
    let saw = false;
    const handler = () => {
      saw = true;
    };
    socket.on(event, handler);
    setTimeout(() => {
      socket.off(event, handler);
      if (saw) {
        reject(new Error(`Unexpected realtime event ${event} was received`));
        return;
      }
      resolve();
    }, windowMs);
  });
}

function authHeaders(session: AuthSessionResult): Record<string, string> {
  return {
    Origin: TEST_ORIGIN,
    Cookie: `apm_access=${session.accessToken}; apm_csrf=${session.csrfToken}`,
    "x-csrf-token": session.csrfToken,
  };
}

describe("T-019 realtime notification delivery (live)", () => {
  let envSnapshot: EnvSnapshot;
  let server: LiveRealtimeServer;

  beforeAll(async () => {
    const started = await startLiveRealtimeServer();
    server = started.server;
    envSnapshot = started.envSnapshot;
  });

  beforeEach(async () => {
    await truncateAllTables();
    await seedDatabase(getDb());
  });

  afterAll(async () => {
    await stopLiveRealtimeServer(server);
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  async function connectAs(user: AuthUser): Promise<SocketIOClient> {
    const socket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(user, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(socket);
    return socket;
  }

  async function loadAlphaBoard(
    session: AuthSessionResult,
  ): Promise<{ boardId: string; columns: BoardColumn[] }> {
    const seed = await seedDatabase(getDb());
    const boardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, seed.projects.alphaId));
    const boardId = boardRows[0]?.id;
    if (!boardId) {
      throw new Error("Alpha board missing from seed");
    }
    const res = await request(server.app)
      .get(`/api/v1/boards/${boardId}`)
      .set("Cookie", `apm_access=${session.accessToken}`);
    expect(res.status).toBe(200);
    return { boardId, columns: res.body.data.columns as BoardColumn[] };
  }

  it("delivers notification:new to the comment recipient's personal room only", async () => {
    const seed = await seedDatabase(getDb());
    const aliceUser: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    const bobUser: AuthUser = { id: seed.users.bobId, email: "bob@apm.local", name: "Bob Member" };

    const bobSocket = await connectAs(bobUser);
    const aliceSocket = await connectAs(aliceUser);

    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { boardId, columns } = await loadAlphaBoard(aliceSession);
    const alphaJoinAck = await joinBoardRoom(aliceSocket, boardId);
    expect(alphaJoinAck.ok).toBe(true);
    const taskId = columns[0]?.tasks[0]?.id;
    expect(taskId).toBeTruthy();

    const bobNotification = waitForSocketEvent(bobSocket, "notification:new");
    const aliceSawNotification = waitForNoEvent(aliceSocket, "notification:new", 1500);
    const commentRes = await request(server.app)
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set(authHeaders(aliceSession))
      .send({ body: "Please review the updated milestone plan" });
    expect(commentRes.status).toBe(201);

    const payload = (await bobNotification) as {
      type: string;
      notification: { recipientId: string; taskId: string; type: string };
    };
    expect(payload.type).toBe("notification:new");
    expect(payload.notification.recipientId).toBe(seed.users.bobId);
    expect(payload.notification.taskId).toBe(taskId);
    expect(payload.notification.type).toBe("COMMENT_ADDED");
    await aliceSawNotification;

    bobSocket.close();
    aliceSocket.close();
  }, 30000);

  it("delivers a TASK_ASSIGNED notification:new to a newly assigned member", async () => {
    const seed = await seedDatabase(getDb());
    const aliceUser: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    const aliceSocket = await connectAs(aliceUser);

    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { columns } = await loadAlphaBoard(aliceSession);
    // Seeded In Progress task is assigned only to Bob; assigning Alice makes her newly assigned.
    const inProgressTaskId = columns[1]?.tasks[0]?.id;
    expect(inProgressTaskId).toBeTruthy();

    const notificationEvent = waitForSocketEvent(aliceSocket, "notification:new");
    const assignRes = await request(server.app)
      .put(`/api/v1/tasks/${inProgressTaskId}/assignees`)
      .set(authHeaders(aliceSession))
      .send({ userIds: [seed.users.bobId, seed.users.aliceId] });
    expect(assignRes.status).toBe(200);

    const payload = (await notificationEvent) as {
      type: string;
      notification: { recipientId: string; taskId: string; type: string };
    };
    expect(payload.type).toBe("notification:new");
    expect(payload.notification.recipientId).toBe(seed.users.aliceId);
    expect(payload.notification.taskId).toBe(inProgressTaskId);
    expect(payload.notification.type).toBe("TASK_ASSIGNED");

    aliceSocket.close();
  }, 30000);
});
