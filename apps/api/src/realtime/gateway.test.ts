import { describe, expect, it, vi } from "vitest";
import type { Server as SocketIOServer } from "socket.io";
import { AppError } from "../lib/errors.js";
import { createRealtimeGateway } from "./gateway.js";
import type { AuthConfig } from "../auth/index.js";

const TEST_AUTH_CONFIG: AuthConfig = {
  nodeEnv: "test",
  jwtAccessSecret: "test-access-secret-minimum-32-chars-ok",
  jwtRefreshSecret: "test-refresh-secret-minimum-32-chars-ok",
  jwtAccessExpiresIn: "15m",
  jwtRefreshExpiresDays: 7,
  cookieSecure: false,
  corsOrigins: ["http://localhost:5173"],
};

const TASK_ID = "55555555-5555-4555-8555-555555555555";
const BOARD_ID = "66666666-6666-4666-8666-666666666666";
const RECIPIENT_ID = "11111111-1111-4111-8111-111111111111";

function createFakeIo(emitMock: ReturnType<typeof vi.fn>) {
  return {
    to: vi.fn(() => ({ emit: emitMock })),
    use: vi.fn(),
    on: vi.fn(),
    sockets: { sockets: { get: vi.fn(() => undefined) } },
  } as unknown as SocketIOServer;
}

describe("@apm/api Wave 3 realtime gateway", () => {
  it("emits task:deleted to the board room with the contract payload", async () => {
    const emitMock = vi.fn();
    const gateway = createRealtimeGateway({
      io: createFakeIo(emitMock),
      authConfig: TEST_AUTH_CONFIG,
    });

    await gateway.emitTaskDeleted(TASK_ID, BOARD_ID);

    expect(emitMock).toHaveBeenCalledWith("task:deleted", {
      type: "task:deleted",
      taskId: TASK_ID,
    });
  });

  it("emits notification:new to the recipient personal room with the contract payload", async () => {
    const emitMock = vi.fn();
    const gateway = createRealtimeGateway({
      io: createFakeIo(emitMock),
      authConfig: TEST_AUTH_CONFIG,
    });
    const notification = {
      id: TASK_ID,
      recipientId: RECIPIENT_ID,
      projectId: null,
      taskId: TASK_ID,
      type: "TASK_ASSIGNED" as const,
      payload: { taskId: TASK_ID, assigneeId: RECIPIENT_ID },
      readAt: null,
      createdAt: "2026-12-05T00:00:00.000Z",
    };

    await gateway.emitNotificationCreated(notification);

    expect(emitMock).toHaveBeenCalledWith("notification:new", {
      type: "notification:new",
      notification,
    });
  });

  it("rejects unauthenticated socket handshakes via the auth middleware", async () => {
    const useMock = vi.fn();
    const io = {
      use: useMock,
      on: vi.fn(),
      to: vi.fn(),
      sockets: { sockets: { get: vi.fn() } },
    } as unknown as SocketIOServer;
    const gateway = createRealtimeGateway({ io, authConfig: TEST_AUTH_CONFIG });
    gateway.setup(io);

    const useHandler = useMock.mock.calls[0][0] as (
      socket: unknown,
      next: (err?: Error) => void,
    ) => Promise<void>;
    let capturedErr: Error | undefined;
    const next = (err?: Error) => {
      capturedErr = err;
    };

    await useHandler({ handshake: { headers: {} } }, next);

    expect(capturedErr).toBeInstanceOf(AppError);
    expect((capturedErr as AppError).statusCode).toBe(401);
  });
});
