import { createApp } from "@apm/api";
import { HealthResponseSchema } from "@apm/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe("API Wave 0 cross-package health smoke", () => {
  it("GET /api/v1/health returns 200 and matches HealthResponseSchema", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();

    const body = res.body as { data: unknown };
    const parsed = HealthResponseSchema.parse(body.data);
    expect(parsed).toEqual({
      status: "ok",
      db: "unconfigured",
    });
  });
});
