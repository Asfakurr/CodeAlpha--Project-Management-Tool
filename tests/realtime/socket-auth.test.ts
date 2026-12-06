import type { Server as SocketIOServer } from "socket.io";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io, type Socket as SocketIOClient } from "socket.io-client";
import {
  signAccessToken,
  verifySocketAuth,
  type AuthConfig,
  type AuthUser,
} from "../../apps/api/src/auth/index.js";
import {
  startLiveRealtimeServer,
  stopLiveRealtimeServer,
  type LiveRealtimeServer,
} from "./helpers.js";
import { closeAllDbPools, restoreTestEnv, type EnvSnapshot } from "../helpers/db.js";

const TEST_USER_ID = "11111111-1111-4111-8111-111111111111";
const TEST_USER: AuthUser = {
  id: TEST_USER_ID,
  email: "alice@apm.local",
  name: "Alice Owner",
};

function waitForConnect(socket: SocketIOClient): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", (error) => reject(error));
  });
}

function waitForConnectError(socket: SocketIOClient): Promise<Error> {
  return new Promise<Error>((resolve, reject) => {
    socket.once("connect_error", (error) => resolve(error));
    socket.once("connect", () => {
      socket.close();
      reject(new Error("Expected connect_error but socket connected"));
    });
  });
}

describe("T-019 realtime socket authentication (live + unit)", () => {
  let envSnapshot: EnvSnapshot;
  let ioServer: SocketIOServer;
  let port: number;
  let allowedOrigin: string;
  let authConfig: AuthConfig;
  let server: LiveRealtimeServer;

  beforeAll(async () => {
    const started = await startLiveRealtimeServer();
    server = started.server;
    envSnapshot = started.envSnapshot;
    ioServer = server.io;
    port = server.port;
    allowedOrigin = server.allowedOrigin;
    authConfig = server.authConfig;
  });

  afterAll(async () => {
    await stopLiveRealtimeServer(server);
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("rejects unauthenticated socket handshakes (missing access cookie) with 401 UNAUTHENTICATED", async () => {
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ["websocket", "polling"],
      reconnection: false,
    });

    const err = await waitForConnectError(socket);
    expect((err as Error).message).toBe("Authentication required");
    expect((err as Error).name).toBe("Error");
    socket.close();
  });

  it("accepts a socket handshake with an allowed origin and a valid access cookie, and joins the personal room", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);
    const cookieHeader = `apm_access=${accessToken}`;

    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ["websocket", "polling"],
      reconnection: false,
      extraHeaders: { Cookie: cookieHeader, Origin: allowedOrigin },
    });

    await waitForConnect(socket);
    const clientId = socket.id;
    expect(clientId).toBeTruthy();
    const connectedSocket = ioServer.sockets.sockets.get(clientId ?? "");
    expect(connectedSocket).toBeTruthy();
    expect([...(connectedSocket?.rooms ?? new Set<string>())]).toContain(`user:${TEST_USER_ID}`);
    socket.close();
  });

  it("rejects socket handshakes with a disallowed origin (valid cookie present)", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);
    const cookieHeader = `apm_access=${accessToken}`;

    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ["websocket", "polling"],
      reconnection: false,
      extraHeaders: { Cookie: cookieHeader, Origin: "https://attacker.example" },
    });

    const err = await waitForConnectError(socket);
    expect((err as Error).message).toBe("WebSocket origin is not allowed");
    socket.close();
  });

  it("rejects socket handshakes with a missing origin (valid cookie present)", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);
    const cookieHeader = `apm_access=${accessToken}`;

    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ["websocket", "polling"],
      reconnection: false,
      extraHeaders: { Cookie: cookieHeader },
    });

    const err = await waitForConnectError(socket);
    expect(err.message).toBe("WebSocket origin is not allowed");
    expect((err as Error & { data?: { code?: string; statusCode?: number } }).data).toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
    socket.close();
  });

  it("accepts a socket handshake with the allowed origin and valid cookie via verifySocketAuth (unit-level)", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);

    await expect(
      verifySocketAuth(
        {
          cookieHeader: `apm_access=${accessToken}`,
          origin: allowedOrigin,
        },
        authConfig,
      ),
    ).resolves.toEqual(TEST_USER);
  });

  it("rejects a socket handshake with a disallowed origin via verifySocketAuth (unit-level)", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);

    await expect(
      verifySocketAuth(
        {
          cookieHeader: `apm_access=${accessToken}`,
          origin: "https://attacker.example",
        },
        authConfig,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });

  it("rejects a socket handshake with a missing origin via verifySocketAuth (unit-level)", async () => {
    const accessToken = signAccessToken(TEST_USER, authConfig);

    await expect(
      verifySocketAuth(
        {
          cookieHeader: `apm_access=${accessToken}`,
        },
        authConfig,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });
});
