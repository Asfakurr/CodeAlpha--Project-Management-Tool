import {
  ApiErrorBodySchema,
  CsrfTokenResponseSchema,
  ERROR_CODES,
  HealthResponseSchema,
} from "@apm/contracts";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { parseEnv } from "./lib/env.js";

describe("API Wave 0/1 app wiring", () => {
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

  it("parseEnv applies expected baseline and auth defaults", () => {
    const env = parseEnv({});
    expect(env).toEqual({
      NODE_ENV: "development",
      PORT: 4001,
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: undefined,
      JWT_ACCESS_SECRET: undefined,
      JWT_REFRESH_SECRET: undefined,
      JWT_ACCESS_EXPIRES_IN: "15m",
      JWT_REFRESH_EXPIRES_DAYS: 7,
      COOKIE_SECURE: "false",
    });
  });

  it("parseEnv normalizes empty strings to undefined for optional secrets", () => {
    const env = parseEnv({
      DATABASE_URL: "",
      JWT_ACCESS_SECRET: "",
      JWT_REFRESH_SECRET: "",
      JWT_REFRESH_EXPIRES_DAYS: "14",
      COOKIE_SECURE: "true",
    });

    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.JWT_ACCESS_SECRET).toBeUndefined();
    expect(env.JWT_REFRESH_SECRET).toBeUndefined();
    expect(env.JWT_REFRESH_EXPIRES_DAYS).toBe(14);
    expect(env.COOKIE_SECURE).toBe("true");
  });

  it("GET /api/v1/auth/me returns 401 UNAUTHENTICATED without auth cookies", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/auth/me").set("x-request-id", "req-auth-me-401");

    expect(res.status).toBe(401);
    expect(res.headers["x-request-id"]).toBe("req-auth-me-401");

    const parsed = ApiErrorBodySchema.parse(res.body);
    expect(parsed.error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
    expect(parsed.error.requestId).toBe("req-auth-me-401");
  });

  it("GET /api/v1/auth/csrf returns 200 with csrfToken and sets apm_csrf cookie", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/auth/csrf");

    expect(res.status).toBe(200);
    const body = res.body as { data: unknown };
    const parsed = CsrfTokenResponseSchema.parse(body.data);
    expect(parsed.csrfToken.length).toBeGreaterThan(0);

    const setCookieHeader = res.headers["set-cookie"];
    expect(setCookieHeader).toBeDefined();
    expect(
      Array.isArray(setCookieHeader) &&
        setCookieHeader.some((cookie) => cookie.startsWith("apm_csrf=")),
    ).toBe(true);
  });

  it("enforces Origin checks on /api/v1 state-changing requests without blocking unauthenticated login validation", async () => {
    const app = createApp();

    const badOriginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "http://evil.example")
      .send({ email: "user@example.com", password: "password123" });

    expect(badOriginRes.status).toBe(403);
    const parsedForbidden = ApiErrorBodySchema.parse(badOriginRes.body);
    expect(parsedForbidden.error.code).toBe(ERROR_CODES.FORBIDDEN);

    const unauthenticatedLoginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({});

    expect(unauthenticatedLoginRes.status).toBe(400);
    const parsedValidation = ApiErrorBodySchema.parse(unauthenticatedLoginRes.body);
    expect(parsedValidation.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });
});
