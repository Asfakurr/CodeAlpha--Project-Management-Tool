import { ApiErrorBodySchema, ERROR_CODES, HealthResponseSchema } from "@apm/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { parseEnv } from "./lib/env.js";

describe("API Wave 0 baseline", () => {
  it("GET /api/v1/health returns ok with unconfigured db by default", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.body).toEqual({
      data: {
        status: "ok",
        db: "unconfigured",
      },
    });
    expect(HealthResponseSchema.parse(res.body.data)).toEqual({
      status: "ok",
      db: "unconfigured",
    });
  });

  it("GET /api/v1/health reflects injected db health check", async () => {
    const healthyApp = createApp({ checkDbHealth: async () => "up" });
    const healthyRes = await request(healthyApp).get("/api/v1/health");
    expect(healthyRes.status).toBe(200);
    expect(healthyRes.body).toEqual({ data: { status: "ok", db: "up" } });

    const degradedApp = createApp({ checkDbHealth: async () => "down" });
    const degradedRes = await request(degradedApp).get("/api/v1/health");
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.body).toEqual({ data: { status: "degraded", db: "down" } });
  });

  it("returns 404 matching ApiErrorBodySchema with NOT_FOUND for unknown paths", async () => {
    const app = createApp();
    const res = await request(app)
      .get("/api/v1/unknown-route")
      .set("x-request-id", "req-wave0-404");

    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBe("req-wave0-404");

    const parsed = ApiErrorBodySchema.parse(res.body);
    expect(parsed.error.code).toBe(ERROR_CODES.NOT_FOUND);
    expect(parsed.error.requestId).toBe("req-wave0-404");
  });

  it("parseEnv applies expected defaults", () => {
    const env = parseEnv({});
    expect(env).toEqual({
      NODE_ENV: "development",
      PORT: 4001,
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: undefined,
    });
  });
});
