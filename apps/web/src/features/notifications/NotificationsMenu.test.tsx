import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "../../lib/apiClient";
import { NotificationsMenu } from "./NotificationsMenu";
import { queryKeys } from "../../lib/queryKeys";
import type { Notification } from "@apm/contracts";

vi.mock("../../lib/apiClient", () => ({
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);

const mockNotifications: Notification[] = [
  {
    id: "88888888-8888-4888-8888-888888888888",
    recipientId: "11111111-1111-4111-8111-111111111111",
    projectId: "44444444-4444-4444-8444-444444444444",
    taskId: "55555555-5555-4555-8555-555555555555",
    type: "TASK_ASSIGNED",
    payload: { taskId: "55555555-5555-4555-8555-555555555555" },
    readAt: null,
    createdAt: "2026-12-05T00:00:00.000Z",
  },
];

describe("NotificationsMenu (T-018 frontend notification UI)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/notifications") {
        return { notifications: mockNotifications };
      }
      if (path === "/notifications/unread-count") {
        return { unreadCount: 2 };
      }
      return {};
    });
  });

  function renderMenu() {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    render(
      <QueryClientProvider client={queryClient}>
        <NotificationsMenu />
      </QueryClientProvider>,
    );
    return { queryClient, invalidateSpy };
  }

  it("renders the unread badge with the unread count", async () => {
    renderMenu();

    const badge = await screen.findByTestId("notifications-unread-badge");
    await waitFor(() => {
      expect(badge.textContent).toBe("2");
    });
  });

  it("renders the notification list when opened and marks a single notification as read", async () => {
    const { invalidateSpy } = renderMenu();

    fireEvent.click(screen.getByTestId("notifications-button"));
    const item = await screen.findByTestId(
      "notification-item-88888888-8888-4888-8888-888888888888",
    );
    expect(item).toBeTruthy();
    expect(screen.getByText("Task assigned")).toBeTruthy();

    fireEvent.click(screen.getByText("Mark read"));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/notifications/read",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(apiFetchMock).toHaveBeenCalledWith(
      "/notifications/read",
      expect.objectContaining({
        body: JSON.stringify({ notificationId: "88888888-8888-4888-8888-888888888888" }),
      }),
    );
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.notifications.all });
    });
  });

  it("marks all notifications as read through the mark-all-read API", async () => {
    const { invalidateSpy } = renderMenu();

    fireEvent.click(screen.getByTestId("notifications-button"));
    const badge = await screen.findByTestId("notifications-unread-badge");
    await waitFor(() => {
      expect(badge.textContent).toBe("2");
    });

    fireEvent.click(screen.getByText("Mark all read"));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/notifications/read/all",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(apiFetchMock).toHaveBeenCalledWith(
      "/notifications/read/all",
      expect.objectContaining({ body: JSON.stringify({}) }),
    );
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.notifications.all });
    });
  });
});
