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
import { ERROR_CODES } from "@apm/contracts";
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

function waitForNoEvent(socket: SocketIOClient, event: string, windowMs = 1000): Promise<void> {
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

describe("T-019 realtime member removal + eviction (live)", () => {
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

  it("emits project:member_removed to the removed member, evicts their sockets, and revokes project access", async () => {
    const seed = await seedDatabase(getDb());
    const alphaProjectId = seed.projects.alphaId;
    const boardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, alphaProjectId));
    const alphaBoardId = boardRows[0]?.id;
    expect(alphaBoardId).toBeTruthy();
    if (!alphaBoardId) {
      throw new Error("Expected board id to be present");
    }

    const bobUser: AuthUser = { id: seed.users.bobId, email: "bob@apm.local", name: "Bob Member" };
    const bobSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(bobUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(bobSocket);
    const bobJoinAck = await joinBoardRoom(bobSocket, alphaBoardId);
    expect(bobJoinAck.ok).toBe(true);

    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });

    const bobRemovedEvent = waitForSocketEvent(bobSocket, "project:member_removed");
    const removeRes = await request(server.app)
      .delete(`/api/v1/projects/${alphaProjectId}/members/${seed.users.bobId}`)
      .set(authHeaders(aliceSession));
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data.removed).toBe(true);

    const removedPayload = (await bobRemovedEvent) as {
      type: string;
      projectId: string;
      userId: string;
    };
    expect(removedPayload.type).toBe("project:member_removed");
    expect(removedPayload.projectId).toBe(alphaProjectId);
    expect(removedPayload.userId).toBe(seed.users.bobId);

    // After eviction, Bob must no longer be a member of the Alpha board room.
    const boardAfterRemoval = await request(server.app)
      .get(`/api/v1/boards/${alphaBoardId}`)
      .set("Cookie", `apm_access=${signAccessToken(bobUser, server.authConfig)}`);
    expect(boardAfterRemoval.status).toBe(403);
    expect(boardAfterRemoval.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    bobSocket.close();
  }, 30000);

  it("stops delivering board events to a removed member's socket", async () => {
    const seed = await seedDatabase(getDb());
    const alphaProjectId = seed.projects.alphaId;
    const boardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, alphaProjectId));
    const alphaBoardId = boardRows[0]?.id;
    expect(alphaBoardId).toBeTruthy();
    if (!alphaBoardId) {
      throw new Error("Expected board id to be present");
    }

    const bobUser: AuthUser = { id: seed.users.bobId, email: "bob@apm.local", name: "Bob Member" };
    const bobSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(bobUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(bobSocket);
    const bobJoinAck = await joinBoardRoom(bobSocket, alphaBoardId);
    expect(bobJoinAck.ok).toBe(true);

    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const bobRemovedEvent = waitForSocketEvent(bobSocket, "project:member_removed");
    const removeRes = await request(server.app)
      .delete(`/api/v1/projects/${alphaProjectId}/members/${seed.users.bobId}`)
      .set(authHeaders(aliceSession));
    expect(removeRes.status).toBe(200);
    await bobRemovedEvent;

    const boardDetail = await request(server.app)
      .get(`/api/v1/boards/${alphaBoardId}`)
      .set("Cookie", `apm_access=${aliceSession.accessToken}`);
    expect(boardDetail.status).toBe(200);
    const columnId = (boardDetail.body.data.columns[0] as { id: string }).id;

    const noTaskCreated = waitForNoEvent(bobSocket, "task:created", 1500);
    const createTaskRes = await request(server.app)
      .post(`/api/v1/columns/${columnId}/tasks`)
      .set(authHeaders(aliceSession))
      .send({ title: "Post-eviction Alpha task" });
    expect(createTaskRes.status).toBe(201);
    await noTaskCreated;

    bobSocket.close();
  }, 30000);
});
