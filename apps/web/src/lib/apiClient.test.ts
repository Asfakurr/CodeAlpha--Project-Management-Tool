import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./apiClient";

describe("apiClient CSRF and single-flight refresh", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = "apm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("attaches x-csrf-token header from apm_csrf cookie on unsafe methods", async () => {
    document.cookie = "apm_csrf=test-csrf-123; path=/";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const data = await apiFetch<{ ok: boolean }>("/projects", {
      method: "POST",
      body: JSON.stringify({ name: "Demo" }),
    });

    expect(data).toEqual({ ok: true });
    const [, init] = fetchSpy.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(headers.get("x-csrf-token")).toBe("test-csrf-123");
  });

  it("runs a single refresh request on 401 and retries original request", async () => {
    document.cookie = "apm_csrf=csrf-abc; path=/";
    let projectsCalls = 0;
    let refreshCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) {
        refreshCalls += 1;
        return new Response(JSON.stringify({ data: { csrfToken: "csrf-abc" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/projects")) {
        projectsCalls += 1;
        if (projectsCalls === 1) {
          return new Response(
            JSON.stringify({
              error: { code: "UNAUTHENTICATED", message: "Expired", requestId: "r1" },
            }),
            { status: 401, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ data: { projects: [] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const result = await apiFetch<{ projects: unknown[] }>("/projects");
    expect(result).toEqual({ projects: [] });
    expect(refreshCalls).toBe(1);
    expect(projectsCalls).toBe(2);
  });
});
