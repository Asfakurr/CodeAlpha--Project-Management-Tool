import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { queryClient } from "../lib/queryClient";

describe("App Wave 2 routing and auth shell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
  });

  it("redirects unauthenticated visitors to the sign-in page", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required",
            requestId: "req-1",
          },
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      ),
    );

    window.history.pushState({}, "", "/projects");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign in to apmTools" })).toBeTruthy();
    });
  });

  it("renders projects list for authenticated users", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              user: {
                id: "11111111-1111-4111-8111-111111111111",
                name: "Alice Owner",
                email: "alice@example.com",
                avatarUrl: null,
                createdAt: "2026-12-01T00:00:00.000Z",
                updatedAt: "2026-12-01T00:00:00.000Z",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/projects")) {
        return new Response(
          JSON.stringify({
            data: {
              projects: [
                {
                  id: "22222222-2222-4222-8222-222222222222",
                  name: "Alpha Launch",
                  description: "Wave 2 project",
                  ownerId: "11111111-1111-4111-8111-111111111111",
                  role: "OWNER",
                  defaultBoardId: "33333333-3333-4333-8333-333333333333",
                  memberCount: 2,
                  createdAt: "2026-12-01T00:00:00.000Z",
                  updatedAt: "2026-12-01T00:00:00.000Z",
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    window.history.pushState({}, "", "/projects");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Alpha Launch")).toBeTruthy();
      expect(screen.getByText("Alice Owner")).toBeTruthy();
    });
  });
});
