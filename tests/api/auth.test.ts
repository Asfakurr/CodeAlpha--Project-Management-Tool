import {
  ApiErrorBodySchema,
  AuthSessionDataSchema,
  ERROR_CODES,
  HealthResponseSchema,
  UserPublicSchema,
} from "@apm/contracts";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/api/src/app.js";
import {
  ACCESS_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  getAuthConfig,
  hashRefreshToken,
  signAccessToken,
} from "../../apps/api/src/auth/index.js";
import {
  TEST_CORS_ORIGIN,
  closeAllDbPools,
  configureTestEnv,
  getTestPgPool,
  restoreTestEnv,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

interface ParsedCookie {
  name: string;
  value: string;
  raw: string;
  attributes: Set<string>;
}

function parseSetCookies(header: string[] | string | undefined): Map<string, ParsedCookie> {
  const map = new Map<string, ParsedCookie>();
  const rawList = Array.isArray(header) ? header : header ? [header] : [];

  for (const raw of rawList) {
    const parts = raw.split(";").map((part) => part.trim());
    const nameValue = parts[0] ?? "";
    const eqIndex = nameValue.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const name = nameValue.slice(0, eqIndex).trim();
    const value = decodeURIComponent(nameValue.slice(eqIndex + 1).trim());
    const attributes = new Set(parts.slice(1).map((attr) => attr.toLowerCase()));
    map.set(name, { name, value, raw, attributes });
  }

  return map;
}

function buildCookieHeader(entries: Record<string, string | undefined>): string {
  return Object.entries(entries)
    .filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
    )
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");
}

function extractAuthCookies(header: string[] | string | undefined): {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  cookies: Map<string, ParsedCookie>;
} {
  const cookies = parseSetCookies(header);
  const accessToken = cookies.get(ACCESS_COOKIE_NAME)?.value ?? "";
  const refreshToken = cookies.get(REFRESH_COOKIE_NAME)?.value ?? "";
  const csrfToken = cookies.get(CSRF_COOKIE_NAME)?.value ?? "";

  expect(accessToken.length).toBeGreaterThan(0);
  expect(refreshToken.length).toBeGreaterThan(0);
  expect(csrfToken.length).toBeGreaterThan(0);

  return { accessToken, refreshToken, csrfToken, cookies };
}

describe("API integration: health, auth lifecycle, rotation, reuse detection, and CSRF/Origin", () => {
  let envSnapshot: EnvSnapshot;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
  });

  beforeEach(async () => {
    await truncateAllTables();
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("GET /api/v1/health returns 200 with db: 'up' when DATABASE_URL is live", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    const body = res.body as { data: unknown };
    expect(HealthResponseSchema.parse(body.data)).toEqual({
      status: "ok",
      db: "up",
    });
  });

  it("POST /api/v1/auth/register normalizes email, sets auth/CSRF cookies, and rejects duplicates & invalid input", async () => {
    const app = createApp();

    const registerRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "  Alice Integration  ",
        email: "  Alice.Mixed@Example.COM  ",
        password: "Password123!",
      });

    expect(registerRes.status).toBe(201);
    const body = registerRes.body as { data: Record<string, unknown> };
    const session = AuthSessionDataSchema.parse(body.data);
    expect(session.user.email).toBe("alice.mixed@example.com");
    expect(session.user.name).toBe("Alice Integration");
    expect("passwordHash" in session.user).toBe(false);
    expect(JSON.stringify(registerRes.body)).not.toContain("passwordHash");

    const { cookies, csrfToken } = extractAuthCookies(registerRes.headers["set-cookie"]);
    expect(csrfToken).toBe(session.csrfToken);

    const accessCookie = cookies.get(ACCESS_COOKIE_NAME);
    const refreshCookie = cookies.get(REFRESH_COOKIE_NAME);
    const csrfCookie = cookies.get(CSRF_COOKIE_NAME);

    expect(accessCookie?.attributes.has("httponly")).toBe(true);
    expect(accessCookie?.attributes.has("path=/")).toBe(true);
    expect(refreshCookie?.attributes.has("httponly")).toBe(true);
    expect(refreshCookie?.attributes.has("path=/api/v1/auth")).toBe(true);
    expect(csrfCookie?.attributes.has("httponly")).toBe(false);

    // Duplicate email differing only in case -> 409 CONFLICT
    const duplicateRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "Alice Duplicate",
        email: "ALICE.MIXED@example.com",
        password: "Password123!",
      });

    expect(duplicateRes.status).toBe(409);
    const duplicateErr = ApiErrorBodySchema.parse(duplicateRes.body);
    expect(duplicateErr.error.code).toBe(ERROR_CODES.CONFLICT);

    // Invalid payload -> 400 VALIDATION_ERROR
    const invalidRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "A",
        email: "not-an-email",
        password: "short",
      });

    expect(invalidRes.status).toBe(400);
    const invalidErr = ApiErrorBodySchema.parse(invalidRes.body);
    expect(invalidErr.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });

  it("POST /api/v1/auth/login sets cookies on valid credentials and returns uniform 401 on wrong password or unknown email", async () => {
    const app = createApp();

    await request(app).post("/api/v1/auth/register").set("Origin", TEST_CORS_ORIGIN).send({
      name: "Bob Login",
      email: "bob.login@apm.local",
      password: "Password123!",
    });

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        email: "BOB.LOGIN@apm.local",
        password: "Password123!",
      });

    expect(loginRes.status).toBe(200);
    const loginBody = loginRes.body as { data: unknown };
    const session = AuthSessionDataSchema.parse(loginBody.data);
    expect(session.user.email).toBe("bob.login@apm.local");
    extractAuthCookies(loginRes.headers["set-cookie"]);

    const wrongPasswordRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        email: "bob.login@apm.local",
        password: "WrongPassword999!",
      });

    expect(wrongPasswordRes.status).toBe(401);
    const wrongPasswordErr = ApiErrorBodySchema.parse(wrongPasswordRes.body);
    expect(wrongPasswordErr.error.code).toBe(ERROR_CODES.INVALID_CREDENTIALS);

    const unknownEmailRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        email: "nobody@apm.local",
        password: "Password123!",
      });

    expect(unknownEmailRes.status).toBe(401);
    const unknownEmailErr = ApiErrorBodySchema.parse(unknownEmailRes.body);
    expect(unknownEmailErr.error.code).toBe(ERROR_CODES.INVALID_CREDENTIALS);
    expect(unknownEmailErr.error.message).toBe(wrongPasswordErr.error.message);
  });

  it("GET /api/v1/auth/me returns 200 when authenticated and 401 on missing, tampered, or expired JWT cookies", async () => {
    const app = createApp();

    const registerRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "Carol Auth",
        email: "carol.auth@apm.local",
        password: "Password123!",
      });
    const session = AuthSessionDataSchema.parse((registerRes.body as { data: unknown }).data);
    const { accessToken } = extractAuthCookies(registerRes.headers["set-cookie"]);

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", buildCookieHeader({ [ACCESS_COOKIE_NAME]: accessToken }));

    expect(meRes.status).toBe(200);
    const meData = (meRes.body as { data: { user: unknown } }).data;
    const parsedUser = UserPublicSchema.parse(meData.user);
    expect(parsedUser.id).toBe(session.user.id);
    expect(parsedUser.email).toBe("carol.auth@apm.local");

    // Missing cookie -> 401
    const missingRes = await request(app).get("/api/v1/auth/me");
    expect(missingRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(missingRes.body).error.code).toBe(ERROR_CODES.UNAUTHENTICATED);

    // Tampered JWT cookie -> 401
    const tamperedToken = `${accessToken.slice(0, -4)}xxxx`;
    const tamperedRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", buildCookieHeader({ [ACCESS_COOKIE_NAME]: tamperedToken }));
    expect(tamperedRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(tamperedRes.body).error.code).toBe(ERROR_CODES.UNAUTHENTICATED);

    // Expired JWT cookie -> 401
    const expiredToken = signAccessToken(
      { id: session.user.id, email: session.user.email, name: session.user.name },
      { ...getAuthConfig(), jwtAccessExpiresIn: "-10s" },
    );
    const expiredRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", buildCookieHeader({ [ACCESS_COOKIE_NAME]: expiredToken }));
    expect(expiredRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(expiredRes.body).error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
  });

  it("POST /api/v1/auth/refresh rotates tokens and revokes all user sessions on refresh-token reuse", async () => {
    const app = createApp();
    const pool = getTestPgPool();

    const registerRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "Rotation User",
        email: "rotation@apm.local",
        password: "Password123!",
      });
    const registered = AuthSessionDataSchema.parse((registerRes.body as { data: unknown }).data);
    const initial = extractAuthCookies(registerRes.headers["set-cookie"]);

    // Rotate refresh token
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", initial.csrfToken)
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: initial.refreshToken,
          [CSRF_COOKIE_NAME]: initial.csrfToken,
        }),
      );

    expect(refreshRes.status).toBe(200);
    const rotated = extractAuthCookies(refreshRes.headers["set-cookie"]);
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    const oldRowRes = await pool.query<{
      id: string;
      revoked_at: Date | null;
      replaced_by_id: string | null;
    }>(
      `SELECT "id", "revoked_at", "replaced_by_id" FROM "refresh_tokens" WHERE "token_hash" = $1`,
      [hashRefreshToken(initial.refreshToken)],
    );
    const newRowRes = await pool.query<{ id: string; revoked_at: Date | null }>(
      `SELECT "id", "revoked_at" FROM "refresh_tokens" WHERE "token_hash" = $1`,
      [hashRefreshToken(rotated.refreshToken)],
    );

    expect(oldRowRes.rows[0]?.revoked_at).not.toBeNull();
    expect(oldRowRes.rows[0]?.replaced_by_id).toBe(newRowRes.rows[0]?.id);
    expect(newRowRes.rows[0]?.revoked_at).toBeNull();

    // Replay already-rotated refresh token -> 401 AND revokes all active tokens for user
    const reuseRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", rotated.csrfToken)
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: initial.refreshToken,
          [CSRF_COOKIE_NAME]: rotated.csrfToken,
        }),
      );

    expect(reuseRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(reuseRes.body).error.code).toBe(ERROR_CODES.UNAUTHENTICATED);

    const activeTokensRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM "refresh_tokens"
       WHERE "user_id" = $1 AND "revoked_at" IS NULL`,
      [registered.user.id],
    );
    expect(Number(activeTokensRes.rows[0]?.count ?? "-1")).toBe(0);

    // Newer valid token must now ALSO fail with 401 because reuse triggered full revocation
    const followUpRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", rotated.csrfToken)
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: rotated.refreshToken,
          [CSRF_COOKIE_NAME]: rotated.csrfToken,
        }),
      );

    expect(followUpRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(followUpRes.body).error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
  });

  it("POST /api/v1/auth/logout returns 204, clears cookies, revokes refresh token in DB, and invalidates /me & /refresh", async () => {
    const app = createApp();
    const pool = getTestPgPool();

    const registerRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "Logout User",
        email: "logout@apm.local",
        password: "Password123!",
      });
    const session = extractAuthCookies(registerRes.headers["set-cookie"]);

    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", session.csrfToken)
      .set(
        "Cookie",
        buildCookieHeader({
          [ACCESS_COOKIE_NAME]: session.accessToken,
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );

    expect(logoutRes.status).toBe(204);

    const clearedCookies = parseSetCookies(logoutRes.headers["set-cookie"]);
    for (const cookieName of [ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME, CSRF_COOKIE_NAME]) {
      const cleared = clearedCookies.get(cookieName);
      expect(cleared).toBeDefined();
      expect(cleared?.value).toBe("");
      expect(
        cleared?.attributes.has("expires=thu, 01 jan 1970 00:00:00 gmt") ||
          cleared?.attributes.has("max-age=0"),
      ).toBe(true);
    }

    const tokenRow = await pool.query<{ revoked_at: Date | null }>(
      `SELECT "revoked_at" FROM "refresh_tokens" WHERE "token_hash" = $1`,
      [hashRefreshToken(session.refreshToken)],
    );
    expect(tokenRow.rows[0]?.revoked_at).not.toBeNull();

    // After cookies are cleared by logout, /me returns 401
    const meAfterLogoutRes = await request(app).get("/api/v1/auth/me");
    expect(meAfterLogoutRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(meAfterLogoutRes.body).error.code).toBe(
      ERROR_CODES.UNAUTHENTICATED,
    );

    // Refresh using the revoked refresh token returns 401
    const refreshAfterLogoutRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", session.csrfToken)
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );
    expect(refreshAfterLogoutRes.status).toBe(401);
    expect(ApiErrorBodySchema.parse(refreshAfterLogoutRes.body).error.code).toBe(
      ERROR_CODES.UNAUTHENTICATED,
    );
  });

  it("enforces CSRF token validation on /logout and /refresh and Origin allowlist on unsafe auth requests", async () => {
    const app = createApp();

    const registerRes = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", TEST_CORS_ORIGIN)
      .send({
        name: "CSRF User",
        email: "csrf@apm.local",
        password: "Password123!",
      });
    const session = extractAuthCookies(registerRes.headers["set-cookie"]);

    // Missing x-csrf-token on /logout -> 403 FORBIDDEN
    const logoutMissingCsrf = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", TEST_CORS_ORIGIN)
      .set(
        "Cookie",
        buildCookieHeader({
          [ACCESS_COOKIE_NAME]: session.accessToken,
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );
    expect(logoutMissingCsrf.status).toBe(403);
    expect(ApiErrorBodySchema.parse(logoutMissingCsrf.body).error.code).toBe(ERROR_CODES.FORBIDDEN);

    // Mismatched x-csrf-token on /logout -> 403 FORBIDDEN
    const logoutMismatchCsrf = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", "mismatched-csrf-token")
      .set(
        "Cookie",
        buildCookieHeader({
          [ACCESS_COOKIE_NAME]: session.accessToken,
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );
    expect(logoutMismatchCsrf.status).toBe(403);
    expect(ApiErrorBodySchema.parse(logoutMismatchCsrf.body).error.code).toBe(
      ERROR_CODES.FORBIDDEN,
    );

    // Missing x-csrf-token on /refresh -> 403 FORBIDDEN
    const refreshMissingCsrf = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );
    expect(refreshMissingCsrf.status).toBe(403);
    expect(ApiErrorBodySchema.parse(refreshMissingCsrf.body).error.code).toBe(
      ERROR_CODES.FORBIDDEN,
    );

    // Mismatched x-csrf-token on /refresh -> 403 FORBIDDEN
    const refreshMismatchCsrf = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("x-csrf-token", "wrong-csrf-token")
      .set(
        "Cookie",
        buildCookieHeader({
          [REFRESH_COOKIE_NAME]: session.refreshToken,
          [CSRF_COOKIE_NAME]: session.csrfToken,
        }),
      );
    expect(refreshMismatchCsrf.status).toBe(403);
    expect(ApiErrorBodySchema.parse(refreshMismatchCsrf.body).error.code).toBe(
      ERROR_CODES.FORBIDDEN,
    );

    // Disallowed Origin on POST /api/v1/auth/login -> 403 FORBIDDEN
    const badOriginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "http://evil.example")
      .send({
        email: "csrf@apm.local",
        password: "Password123!",
      });
    expect(badOriginRes.status).toBe(403);
    expect(ApiErrorBodySchema.parse(badOriginRes.body).error.code).toBe(ERROR_CODES.FORBIDDEN);
  });
});
