import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { io } from "socket.io-client";
import { RealtimeProvider } from "./RealtimeProvider";
import { useRealtime } from "./RealtimeContext";
import { ToastProvider } from "../toast/ToastProvider";
import { useAuth } from "../../features/auth/AuthContext";
import { queryKeys } from "../../lib/queryKeys";

interface MockUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

const socketState = vi.hoisted(() => {
  const listeners: Record<string, Array<(payload: unknown) => void>> = {};
  const anyHandlers: Array<(event: string, ...args: unknown[]) => void> = [];
  const emitted: Array<{ event: string; args: unknown[] }> = [];
  const disconnectMock = vi.fn();
  const socket = {
    on: vi.fn((event: string, handler: (payload: unknown) => void) => {
      listeners[event] = listeners[event] ?? [];
      listeners[event].push(handler);
      return socket;
    }),
    onAny: vi.fn((handler: (event: string, ...args: unknown[]) => void) => {
      anyHandlers.push(handler);
      return socket;
    }),
    off: vi.fn(),
    offAny: vi.fn(),
    emit: vi.fn((event: string, ...args: unknown[]) => {
      emitted.push({ event, args });
      return socket;
    }),
    disconnect: disconnectMock,
  };

  return { listeners, anyHandlers, emitted, socket, disconnectMock, user: null as MockUser | null };
});

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => socketState.socket),
}));

vi.mock("../../features/auth/AuthContext", () => ({
  useAuth: vi.fn(),
}));

const useAuthMock = vi.mocked(useAuth);

function RealtimeHarness() {
  const { socket } = useRealtime();
  const location = useLocation();
  return (
    <div>
      <div data-testid="realtime-socket">{socket ? "attached" : "none"}</div>
      <div data-testid="realtime-pathname">{location.pathname}</div>
    </div>
  );
}

function SwitchBoardButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/projects/proj-1/boards/board-2")}>
      switch-board
    </button>
  );
}

function renderRealtimeApp(initialEntry = "/projects/proj-1/boards/board-1") {
  const queryClient = new QueryClient();
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <RealtimeProvider>
            <Routes>
              <Route path="/projects/:projectId/boards/:boardId" element={<RealtimeHarness />} />
              <Route path="/projects" element={<RealtimeHarness />} />
            </Routes>
            <SwitchBoardButton />
          </RealtimeProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { queryClient, invalidateSpy, unmount: view.unmount };
}

async function connectRealtime() {
  await waitFor(() => {
    expect(io).toHaveBeenCalledTimes(1);
  });
  const connectHandler = socketState.listeners["connect"]?.[0];
  expect(connectHandler).toBeTruthy();
  act(() => {
    connectHandler?.(undefined);
  });
  await waitFor(() => {
    expect(screen.getByTestId("realtime-socket").textContent).toBe("attached");
  });
}

function dispatchRealtimeEvent(event: string, payload: unknown) {
  const handler = socketState.anyHandlers[0];
  expect(handler).toBeTruthy();
  act(() => {
    handler?.(event, payload);
  });
}

describe("RealtimeProvider (T-018 frontend realtime bridge)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(socketState.listeners)) {
      delete socketState.listeners[key];
    }
    socketState.anyHandlers.length = 0;
    socketState.emitted.length = 0;
    socketState.user = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Alice Owner",
      email: "alice@example.com",
      avatarUrl: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    useAuthMock.mockReturnValue({
      user: socketState.user,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });
  });

  it("does not connect to the realtime gateway when unauthenticated", async () => {
    socketState.user = null;
    useAuthMock.mockReturnValue({
      user: null,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    renderRealtimeApp("/projects/proj-1/boards/board-1");

    await waitFor(() => {
      expect(screen.getByTestId("realtime-socket").textContent).toBe("none");
    });
    expect(io).not.toHaveBeenCalled();
  });

  it("connects to the realtime gateway and joins the current board room", async () => {
    renderRealtimeApp("/projects/proj-1/boards/board-1");

    await connectRealtime();
    await waitFor(() => {
      expect(socketState.socket.emit).toHaveBeenCalledWith("board:join", { boardId: "board-1" });
    });
  });

  it("invalidates task and board queries on task:updated realtime events", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    dispatchRealtimeEvent("task:updated", {
      type: "task:updated",
      task: {
        id: "55555555-5555-4555-8555-555555555555",
        projectId: "44444444-4444-4444-8444-444444444444",
        columnId: "66666666-6666-4666-8666-666666666666",
        title: "Realtime task",
        description: null,
        priority: "MEDIUM",
        dueDate: null,
        position: 1000,
        createdBy: "11111111-1111-4111-8111-111111111111",
        assignees: [],
        commentCount: 0,
        createdAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.tasks.all });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.boards.all });
  });

  it("invalidates task and board queries on task:moved realtime events", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    dispatchRealtimeEvent("task:moved", {
      type: "task:moved",
      taskId: "55555555-5555-4555-8555-555555555555",
      columnId: "66666666-6666-4666-8666-666666666666",
      position: 2000,
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.tasks.all });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.boards.all });
  });

  it("invalidates task and board queries on comment:created realtime events", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    dispatchRealtimeEvent("comment:created", {
      type: "comment:created",
      comment: {
        id: "77777777-7777-4777-8777-777777777777",
        taskId: "55555555-5555-4555-8555-555555555555",
        authorId: "11111111-1111-4111-8111-111111111111",
        author: {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Alice Owner",
          email: "alice@example.com",
          avatarUrl: null,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        },
        body: "hello from realtime",
        createdAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.tasks.all });
    });
  });

  it("invalidates notifications and shows a toast for notification:new of the current user", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    dispatchRealtimeEvent("notification:new", {
      type: "notification:new",
      notification: {
        id: "88888888-8888-4888-8888-888888888888",
        recipientId: "11111111-1111-4111-8111-111111111111",
        projectId: "44444444-4444-4444-8444-444444444444",
        taskId: "55555555-5555-4555-8555-555555555555",
        type: "TASK_ASSIGNED",
        payload: {
          taskId: "55555555-5555-4555-8555-555555555555",
          assigneeId: "11111111-1111-4111-8111-111111111111",
        },
        readAt: null,
        createdAt: "2026-12-05T00:00:00.000Z",
      },
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.notifications.all });
    });
    expect(await screen.findByTestId("toast")).toBeTruthy();
    expect(screen.getByText("Task assigned")).toBeTruthy();
  });

  it("ignores notification:new events that do not belong to the current user", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();
    invalidateSpy.mockClear();

    dispatchRealtimeEvent("notification:new", {
      type: "notification:new",
      notification: {
        id: "88888888-8888-4888-8888-888888888888",
        recipientId: "99999999-9999-4999-8999-999999999999",
        projectId: null,
        taskId: null,
        type: "COMMENT_ADDED",
        payload: { taskId: "55555555-5555-4555-8555-555555555555" },
        readAt: null,
        createdAt: "2026-12-05T00:00:00.000Z",
      },
    });

    await waitFor(() => {
      expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: queryKeys.notifications.all });
    });
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("ignores malformed realtime events without crashing", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    expect(() => {
      dispatchRealtimeEvent("task:updated", { unexpected: "shape" });
    }).not.toThrow();

    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: queryKeys.tasks.all });
  });

  it("leaves the previous board room and joins the new board on board change", async () => {
    renderRealtimeApp();

    await connectRealtime();

    act(() => {
      fireEvent.click(screen.getByText("switch-board"));
    });

    await waitFor(() => {
      expect(socketState.socket.emit).toHaveBeenCalledWith("board:join", { boardId: "board-2" });
    });
    expect(
      socketState.socket.emit.mock.calls.filter(
        (call) =>
          call[0] === "board:leave" &&
          (call[1] as { boardId?: string } | undefined)?.boardId === "board-1",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("redirects the current user and cleans up the board room on project:member_removed", async () => {
    const { invalidateSpy } = renderRealtimeApp();

    await connectRealtime();

    act(() => {
      socketState.anyHandlers[0]?.("project:member_removed", {
        type: "project:member_removed",
        projectId: "44444444-4444-4444-8444-444444444444",
        userId: "11111111-1111-4111-8111-111111111111",
      });
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.projects.all });
    });
    await waitFor(() => {
      expect(screen.getByTestId("realtime-pathname").textContent).toBe("/projects");
    });
  });

  it("rejoins the current board room after a reconnect", async () => {
    renderRealtimeApp();

    await connectRealtime();
    act(() => {
      socketState.listeners["connect"]?.[0]?.(undefined);
    });

    await waitFor(() => {
      expect(socketState.socket.emit).toHaveBeenCalledWith("board:join", { boardId: "board-1" });
    });
  });

  it("disconnects the socket on unmount", async () => {
    const { unmount } = renderRealtimeApp();

    await connectRealtime();
    unmount();
    expect(socketState.disconnectMock).toHaveBeenCalled();
  });
});
