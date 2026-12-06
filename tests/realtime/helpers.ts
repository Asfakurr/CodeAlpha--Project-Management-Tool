import { createServer, type Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { io, type Socket as SocketIOClient } from "socket.io-client";
import { createApp } from "../../apps/api/src/app.js";
import { setRealtimeGateway } from "../../apps/api/src/realtime/index.js";
import { createRealtimeGateway } from "../../apps/api/src/realtime/gateway.js";
import type { AuthConfig } from "../../apps/api/src/auth/index.js";
import {
  configureTestEnv,
  TEST_JWT_ACCESS_SECRET,
  TEST_JWT_REFRESH_SECRET,
  type EnvSnapshot,
} from "../helpers/db.js";

export const TEST_AUTH_CONFIG: AuthConfig = {
  nodeEnv: "test",
  jwtAccessSecret: TEST_JWT_ACCESS_SECRET,
  jwtRefreshSecret: TEST_JWT_REFRESH_SECRET,
  jwtAccessExpiresIn: "15m",
  jwtRefreshExpiresDays: 7,
  cookieSecure: false,
  corsOrigins: ["http://localhost:5173"],
};

export interface LiveRealtimeServer {
  app: ReturnType<typeof createApp>;
  httpServer: HttpServer;
  io: SocketIOServer;
  port: number;
  allowedOrigin: string;
  authConfig: AuthConfig;
}

export async function startLiveRealtimeServer(): Promise<{
  server: LiveRealtimeServer;
  envSnapshot: EnvSnapshot;
}> {
  const envSnapshot = configureTestEnv();
  const app = createApp();
  const httpServer = createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
  const address = httpServer.address();
  const port = address && typeof address === "object" ? address.port : 0;
  const allowedOrigin = `http://127.0.0.1:${port}`;
  const authConfig = { ...TEST_AUTH_CONFIG, corsOrigins: [allowedOrigin] };

  const io = new SocketIOServer(httpServer, {
    cors: { origin: [allowedOrigin], credentials: true },
  });
  const gateway = createRealtimeGateway({ io, authConfig });
  setRealtimeGateway(gateway);
  gateway.setup(io);

  return { server: { app, httpServer, io, port, allowedOrigin, authConfig }, envSnapshot };
}

export async function stopLiveRealtimeServer(server: LiveRealtimeServer): Promise<void> {
  await new Promise<void>((resolve) => {
    server.io.close(() => resolve());
  });
  await new Promise<void>((resolve) => {
    server.httpServer.close(() => resolve());
  });
}

export interface RealtimeClientOptions {
  cookie?: string;
  origin?: string;
}

export function connectRealtimeClient(
  server: LiveRealtimeServer,
  options: RealtimeClientOptions = {},
): SocketIOClient {
  const extraHeaders: Record<string, string> = {};
  if (options.cookie) {
    extraHeaders.Cookie = options.cookie;
  }
  if (options.origin) {
    extraHeaders.Origin = options.origin;
  }

  return io(`http://127.0.0.1:${server.port}`, {
    transports: ["websocket", "polling"],
    reconnection: false,
    ...(Object.keys(extraHeaders).length > 0 ? { extraHeaders } : {}),
  });
}

export async function waitForSocketConnect(socket: SocketIOClient): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", (err) => reject(err));
  });
}

export function waitForSocketConnectError(socket: SocketIOClient): Promise<Error> {
  return new Promise<Error>((resolve, reject) => {
    socket.once("connect_error", (err) => resolve(err));
    socket.once("connect", () => {
      socket.close();
      reject(new Error("Socket.IO client connected unexpectedly"));
    });
  });
}

export interface BoardJoinAck {
  ok: boolean;
  error?: { code: string };
}

export function joinBoardRoom(socket: SocketIOClient, boardId: string): Promise<BoardJoinAck> {
  return new Promise<BoardJoinAck>((resolve) => {
    socket.emit("board:join", { boardId }, (_err: Error | null, ack: BoardJoinAck) => resolve(ack));
  });
}
