import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Socket as SocketIOClient } from "socket.io-client";
import { eq } from "drizzle-orm";
import request from "supertest";
import { loginUser, signAccessToken, type AuthUser } from "../../apps/api/src/auth/index.js";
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

describe("T-019 realtime board rooms (live)", () => {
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

  it("allows a project member to join the board room and rejects a non-member", async () => {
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

    const aliceUser: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    const aliceSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(aliceUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(aliceSocket);
    const aliceAck = await joinBoardRoom(aliceSocket, alphaBoardId);
    expect(aliceAck.ok).toBe(true);

    const carolUser: AuthUser = {
      id: seed.users.carolId,
      email: "carol@apm.local",
      name: "Carol Owner",
    };
    const carolSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(carolUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(carolSocket);
    const carolAck = await joinBoardRoom(carolSocket, alphaBoardId);
    expect(carolAck.ok).toBe(false);
    expect(carolAck.error?.code).toBe(ERROR_CODES.FORBIDDEN);

    aliceSocket.close();
    carolSocket.close();
  }, 20000);

  it("rejects board join for an unknown board with NOT_FOUND", async () => {
    const seed = await seedDatabase(getDb());
    const user: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    const socket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(user, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(socket);

    const ack = await joinBoardRoom(socket, "00000000-0000-4000-8000-000000000000");

    expect(ack.ok).toBe(false);
    expect(ack.error?.code).toBe(ERROR_CODES.NOT_FOUND);
    socket.close();
  }, 20000);

  it("delivers task:created only to sockets joined to the task's board (cross-board isolation)", async () => {
    const seed = await seedDatabase(getDb());
    const betaProjectId = seed.projects.betaId;
    const betaBoardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, betaProjectId));
    const betaBoardId = betaBoardRows[0]?.id;
    expect(betaBoardId).toBeTruthy();
    if (!betaBoardId) {
      throw new Error("Expected board id to be present");
    }

    const alphaProjectId = seed.projects.alphaId;
    const alphaBoardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, alphaProjectId));
    const alphaBoardId = alphaBoardRows[0]?.id;
    expect(alphaBoardId).toBeTruthy();
    if (!alphaBoardId) {
      throw new Error("Expected board id to be present");
    }

    const carolUser: AuthUser = {
      id: seed.users.carolId,
      email: "carol@apm.local",
      name: "Carol Owner",
    };
    const carolSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(carolUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(carolSocket);
    const carolJoinAck = await joinBoardRoom(carolSocket, betaBoardId);
    expect(carolJoinAck.ok).toBe(true);

    const aliceUser: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    const aliceSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(aliceUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(aliceSocket);
    const aliceJoinAck = await joinBoardRoom(aliceSocket, alphaBoardId);
    expect(aliceJoinAck.ok).toBe(true);

    const carolSession = await loginUser({ email: "carol@apm.local", password: "Password123!" });
    const boardDetail = await request(server.app)
      .get(`/api/v1/boards/${betaBoardId}`)
      .set("Cookie", `apm_access=${carolSession.accessToken}`);
    expect(boardDetail.status).toBe(200);
    const columnId = (boardDetail.body.data.columns[0] as { id: string }).id;

    const taskCreatedEvent = waitForSocketEvent(carolSocket, "task:created");
    const createTaskRes = await request(server.app)
      .post(`/api/v1/columns/${columnId}/tasks`)
      .set("Origin", "http://localhost:5173")
      .set("Cookie", `apm_access=${carolSession.accessToken}; apm_csrf=${carolSession.csrfToken}`)
      .set("x-csrf-token", carolSession.csrfToken)
      .send({ title: "Realtime cross-board task" });
    expect(createTaskRes.status).toBe(201);

    const receivedByCarol = await taskCreatedEvent;
    expect((receivedByCarol as { type: string }).type).toBe("task:created");

    // The Alpha-room socket must not receive events scoped to the Beta room.
    await new Promise((resolve) => setTimeout(resolve, 750));
    const aliceSawEvent = await new Promise<boolean>((resolve) => {
      let saw = false;
      const onAnyHandler = (emittedEvent: string) => {
        if (emittedEvent === "task:created") {
          saw = true;
        }
      };
      aliceSocket.onAny(onAnyHandler);
      setTimeout(() => {
        aliceSocket.offAny(onAnyHandler);
        resolve(saw);
      }, 500);
    });
    expect(aliceSawEvent).toBe(false);

    carolSocket.close();
    aliceSocket.close();
  }, 30000);
});
