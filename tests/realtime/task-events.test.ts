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
  title: string;
  tasks: Array<{ id: string; title: string }>;
}

interface BoardDetail {
  columns: BoardColumn[];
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

function authHeaders(session: AuthSessionResult): Record<string, string> {
  return {
    Origin: TEST_ORIGIN,
    Cookie: `apm_access=${session.accessToken}; apm_csrf=${session.csrfToken}`,
    "x-csrf-token": session.csrfToken,
  };
}

describe("T-019 realtime task events (live)", () => {
  let envSnapshot: EnvSnapshot;
  let server: LiveRealtimeServer;
  let aliceSocket: SocketIOClient;

  beforeAll(async () => {
    const started = await startLiveRealtimeServer();
    server = started.server;
    envSnapshot = started.envSnapshot;
  });

  beforeEach(async () => {
    await truncateAllTables();
    await seedDatabase(getDb());

    const seed = await seedDatabase(getDb());
    const aliceUser: AuthUser = {
      id: seed.users.aliceId,
      email: "alice@apm.local",
      name: "Alice Owner",
    };
    aliceSocket = connectRealtimeClient(server, {
      cookie: `apm_access=${signAccessToken(aliceUser, server.authConfig)}`,
      origin: server.allowedOrigin,
    });
    await waitForSocketConnect(aliceSocket);

    const alphaProjectId = seed.projects.alphaId;
    const boardRows = await getDb()
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.projectId, alphaProjectId));
    const alphaBoardId = boardRows[0]?.id;
    if (!alphaBoardId) {
      throw new Error("Alpha board missing from seed");
    }
    const joinAck = await joinBoardRoom(aliceSocket, alphaBoardId);
    expect(joinAck.ok).toBe(true);
  });

  afterAll(async () => {
    await stopLiveRealtimeServer(server);
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  async function loadAlphaBoard(
    session: AuthSessionResult,
  ): Promise<{ boardId: string; board: BoardDetail }> {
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
    return { boardId, board: res.body.data as BoardDetail };
  }

  it("BUG D1: task:updated is not emitted when a task is edited through PATCH /tasks/:taskId", async () => {
    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { board } = await loadAlphaBoard(aliceSession);
    const taskId = board.columns[0]?.tasks[0]?.id;
    expect(taskId).toBeTruthy();

    const taskUpdatedEvent = waitForSocketEvent(aliceSocket, "task:updated", 2000);
    const patchRes = await request(server.app)
      .patch(`/api/v1/tasks/${taskId}`)
      .set(authHeaders(aliceSession))
      .send({ title: "Renamed milestone after QA edit" });
    expect(patchRes.status).toBe(200);

    const payload = (await taskUpdatedEvent) as { type: string; task: { title: string } };
    expect(payload.type).toBe("task:updated");
    expect(payload.task.title).toBe("Renamed milestone after QA edit");
  }, 30000);

  it("emits task:updated when assignees change (existing baseline behaviour)", async () => {
    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const seed = await seedDatabase(getDb());
    const { board } = await loadAlphaBoard(aliceSession);
    const taskId = board.columns[0]?.tasks[0]?.id;
    expect(taskId).toBeTruthy();

    const taskUpdatedEvent = waitForSocketEvent(aliceSocket, "task:updated", 10000);
    const assignRes = await request(server.app)
      .put(`/api/v1/tasks/${taskId}/assignees`)
      .set(authHeaders(aliceSession))
      .send({ userIds: [seed.users.aliceId] });
    expect(assignRes.status).toBe(200);

    const payload = (await taskUpdatedEvent) as { type: string; task: { id: string } };
    expect(payload.type).toBe("task:updated");
    expect(payload.task.id).toBe(taskId);
  }, 30000);

  it("emits task:moved to board sockets when a task changes column", async () => {
    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { board } = await loadAlphaBoard(aliceSession);
    const todoTaskId = board.columns[0]?.tasks[0]?.id;
    const targetColumnId = board.columns[1]?.id;
    expect(todoTaskId).toBeTruthy();
    expect(targetColumnId).toBeTruthy();

    const taskMovedEvent = waitForSocketEvent(aliceSocket, "task:moved", 10000);
    const moveRes = await request(server.app)
      .patch(`/api/v1/tasks/${todoTaskId}/move`)
      .set(authHeaders(aliceSession))
      .send({ targetColumnId, position: 1000 });
    expect(moveRes.status).toBe(200);

    const payload = (await taskMovedEvent) as {
      type: string;
      taskId: string;
      columnId: string;
      position: number;
    };
    expect(payload.type).toBe("task:moved");
    expect(payload.taskId).toBe(todoTaskId);
    expect(payload.columnId).toBe(targetColumnId);
    expect(payload.position).toBe(1000);
  }, 30000);

  it("emits task:deleted to board sockets when a task is removed", async () => {
    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { board } = await loadAlphaBoard(aliceSession);
    const taskId = board.columns[0]?.tasks[0]?.id;
    expect(taskId).toBeTruthy();

    const taskDeletedEvent = waitForSocketEvent(aliceSocket, "task:deleted", 10000);
    const deleteRes = await request(server.app)
      .delete(`/api/v1/tasks/${taskId}`)
      .set(authHeaders(aliceSession));
    expect(deleteRes.status).toBe(200);

    const payload = (await taskDeletedEvent) as { type: string; taskId: string };
    expect(payload.type).toBe("task:deleted");
    expect(payload.taskId).toBe(taskId);
  }, 30000);

  it("emits comment:created to board sockets when a comment is added", async () => {
    const aliceSession = await loginUser({ email: "alice@apm.local", password: TEST_PASSWORD });
    const { board } = await loadAlphaBoard(aliceSession);
    const taskId = board.columns[0]?.tasks[0]?.id;
    expect(taskId).toBeTruthy();

    const commentCreatedEvent = waitForSocketEvent(aliceSocket, "comment:created", 10000);
    const commentRes = await request(server.app)
      .post(`/api/v1/tasks/${taskId}/comments`)
      .set(authHeaders(aliceSession))
      .send({ body: "Realtime comment delivery check" });
    expect(commentRes.status).toBe(201);

    const payload = (await commentCreatedEvent) as {
      type: string;
      comment: { body: string; authorId: string };
    };
    expect(payload.type).toBe("comment:created");
    expect(payload.comment.body).toBe("Realtime comment delivery check");
    expect(payload.comment.authorId).toBe(aliceSession.user.id);
  }, 30000);
});
