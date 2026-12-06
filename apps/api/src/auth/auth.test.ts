import { ERROR_CODES } from "@apm/contracts";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DbExecutor } from "../db/client.js";
import { AppError } from "../lib/errors.js";
import { getAuthConfig, getCookieConfig, type AuthConfig } from "./config.js";
import { createVerifyOriginAndCsrf } from "./csrf.js";
import { authenticate, verifySocketAuth } from "./middleware.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  assertCanDeleteComment,
  assertCanDeleteTask,
  assertCanEditComment,
  assertProjectRole,
  canDeleteComment,
  canDeleteTask,
  canEditComment,
  parseUuidParam,
  requireCommentDeletePermission,
  requireCommentEditPermission,
  requireProjectMember,
  requireProjectRole,
  requireTaskDeletePermission,
} from "./rbac.js";
import { createAuthRouter } from "./routes.js";
import {
  ACCESS_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  generateCsrfToken,
  generateRefreshToken,
  getCsrfCookieOptions,
  hashRefreshToken,
  setAuthCookies,
  setCsrfCookie,
  signAccessToken,
  verifyAccessToken,
  type AuthUser,
} from "./tokens.js";

const TEST_CONFIG: AuthConfig = {
  nodeEnv: "test",
  jwtAccessSecret: "test-access-secret-minimum-32-chars-ok",
  jwtRefreshSecret: "test-refresh-secret-minimum-32-chars-ok",
  jwtAccessExpiresIn: "15m",
  jwtRefreshExpiresDays: 7,
  cookieSecure: false,
  corsOrigins: ["http://localhost:5173"],
};

const USER_ALICE: AuthUser = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@apm.local",
  name: "Alice Owner",
};

const USER_BOB_ID = "22222222-2222-4222-8222-222222222222";
const USER_CAROL_ID = "33333333-3333-4333-8333-333333333333";
const PROJECT_ALPHA_ID = "44444444-4444-4444-8444-444444444444";
const TASK_ID = "55555555-5555-4555-8555-555555555555";
const COLUMN_ID = "66666666-6666-4666-8666-666666666666";
const COMMENT_ID = "77777777-7777-4777-8777-777777777777";

function createMockResponse() {
  const cookieCalls: Array<{ name: string; value: string; options: unknown }> = [];
  const clearedCalls: Array<{ name: string; options: unknown }> = [];

  const res = {
    cookie(name: string, value: string, options: unknown) {
      cookieCalls.push({ name, value, options });
      return res;
    },
    clearCookie(name: string, options: unknown) {
      clearedCalls.push({ name, options });
      return res;
    },
  } as unknown as Response;

  return { res, cookieCalls, clearedCalls };
}

function createMockRequest(overrides: {
  method?: string;
  originalUrl?: string;
  path?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
  params?: Record<string, string>;
  user?: AuthUser;
}): Request {
  const normalizedHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(overrides.headers ?? {})) {
    normalizedHeaders.set(k.toLowerCase(), v);
  }

  return {
    method: overrides.method ?? "GET",
    originalUrl: overrides.originalUrl ?? "/",
    path: overrides.path ?? "/",
    cookies: overrides.cookies ?? {},
    params: overrides.params ?? {},
    user: overrides.user,
    header(name: string) {
      return normalizedHeaders.get(name.toLowerCase());
    },
  } as unknown as Request;
}

function createQueuedDbExecutor(queryResults: Array<Array<Record<string, unknown>>>): DbExecutor {
  let index = 0;
  const nextRows = async () => {
    const rows = queryResults[index] ?? [];
    index += 1;
    return rows;
  };

  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: nextRows,
        }),
        innerJoin: () => ({
          where: () => ({
            limit: nextRows,
          }),
        }),
      }),
    }),
  } as unknown as DbExecutor;
}

describe("auth config", () => {
  it("parses defaults when secrets are provided", () => {
    const config = getAuthConfig({
      JWT_ACCESS_SECRET: "a".repeat(32),
      JWT_REFRESH_SECRET: "b".repeat(32),
    });

    expect(config).toEqual({
      nodeEnv: "development",
      jwtAccessSecret: "a".repeat(32),
      jwtRefreshSecret: "b".repeat(32),
      jwtAccessExpiresIn: "15m",
      jwtRefreshExpiresDays: 7,
      cookieSecure: false,
      corsOrigins: ["http://localhost:5173"],
    });
  });

  it("parses comma-separated CORS origins and COOKIE_SECURE=true", () => {
    const config = getAuthConfig({
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "a".repeat(32),
      JWT_REFRESH_SECRET: "b".repeat(32),
      JWT_ACCESS_EXPIRES_IN: "10m",
      JWT_REFRESH_EXPIRES_DAYS: "14",
      COOKIE_SECURE: "true",
      CORS_ORIGIN: "https://app.example.com, https://admin.example.com",
    });

    expect(config.cookieSecure).toBe(true);
    expect(config.jwtAccessExpiresIn).toBe("10m");
    expect(config.jwtRefreshExpiresDays).toBe(14);
    expect(config.corsOrigins).toEqual(["https://app.example.com", "https://admin.example.com"]);
  });

  it("throws 500 INTERNAL_ERROR when secrets are missing or too short in production", () => {
    expect(() => getAuthConfig({})).toThrowError(AppError);

    try {
      getAuthConfig({
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: "too-short",
        JWT_REFRESH_SECRET: "b".repeat(32),
      });
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(500);
      expect((err as AppError).code).toBe(ERROR_CODES.INTERNAL_ERROR);
    }
  });

  it("parses getCookieConfig({}) without requiring JWT secrets", () => {
    expect(getCookieConfig({})).toEqual({
      cookieSecure: false,
      jwtRefreshExpiresDays: 7,
      corsOrigins: ["http://localhost:5173"],
    });
  });
});

describe("password hashing (scrypt)", () => {
  it("hashes and verifies a valid password using random salts", async () => {
    const hashA = await hashPassword("CorrectHorseBatteryStaple!");
    const hashB = await hashPassword("CorrectHorseBatteryStaple!");

    expect(hashA).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    await expect(verifyPassword("CorrectHorseBatteryStaple!", hashA)).resolves.toBe(true);
    await expect(verifyPassword("WrongPassword!", hashA)).resolves.toBe(false);
  });

  it("rejects empty or >128 character passwords", async () => {
    await expect(hashPassword("")).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
    await expect(hashPassword("x".repeat(129))).rejects.toMatchObject({
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
    await expect(verifyPassword("x".repeat(129), "scrypt$16384$8$1$aa$bb")).resolves.toBe(false);
  });

  it("returns false for malformed stored hash strings", async () => {
    await expect(verifyPassword("Password123!", "not-a-valid-hash")).resolves.toBe(false);
    await expect(verifyPassword("Password123!", "bcrypt$10$1$1$aa$bb")).resolves.toBe(false);
    await expect(verifyPassword("Password123!", "scrypt$15$8$1$abcd$abcd")).resolves.toBe(false);
    await expect(verifyPassword("Password123!", "scrypt$16384$8$1$abc$abcd")).resolves.toBe(false);
  });
});

describe("tokens and auth cookies", () => {
  it("signs and verifies access JWTs", () => {
    const token = signAccessToken(USER_ALICE, TEST_CONFIG);
    const decoded = verifyAccessToken(token, TEST_CONFIG);
    expect(decoded).toEqual(USER_ALICE);
  });

  it("rejects tampered, wrong-type, or expired access JWTs with 401 UNAUTHENTICATED", () => {
    const token = signAccessToken(USER_ALICE, TEST_CONFIG);
    expect(() => verifyAccessToken(`${token}tamper`, TEST_CONFIG)).toThrowError(AppError);

    const wrongTypeToken = jwt.sign(
      { email: USER_ALICE.email, name: USER_ALICE.name, typ: "refresh" },
      TEST_CONFIG.jwtAccessSecret,
      { algorithm: "HS256", subject: USER_ALICE.id, expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(wrongTypeToken, TEST_CONFIG)).toThrowError(
      expect.objectContaining({ statusCode: 401, code: ERROR_CODES.UNAUTHENTICATED }),
    );

    const expiredToken = jwt.sign(
      { email: USER_ALICE.email, name: USER_ALICE.name, typ: "access" },
      TEST_CONFIG.jwtAccessSecret,
      { algorithm: "HS256", subject: USER_ALICE.id, expiresIn: "-10s" },
    );
    expect(() => verifyAccessToken(expiredToken, TEST_CONFIG)).toThrowError(
      expect.objectContaining({ statusCode: 401, code: ERROR_CODES.UNAUTHENTICATED }),
    );
  });

  it("generates opaque refresh tokens, deterministic SHA-256 hashes, and CSRF tokens", () => {
    const raw1 = generateRefreshToken();
    const raw2 = generateRefreshToken();
    expect(raw1).not.toBe(raw2);
    expect(raw1.length).toBeGreaterThanOrEqual(48);

    const hash1 = hashRefreshToken(raw1);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(raw1)).toBe(hash1);
    expect(hashRefreshToken(raw2)).not.toBe(hash1);

    expect(generateCsrfToken().length).toBeGreaterThanOrEqual(32);
  });

  it("sets and clears HttpOnly auth cookies and readable CSRF cookie with expected paths", () => {
    const { res, cookieCalls, clearedCalls } = createMockResponse();

    setAuthCookies(
      res,
      { accessToken: "acc", refreshToken: "ref", csrfToken: "csrf" },
      { ...TEST_CONFIG, cookieSecure: true },
    );

    expect(cookieCalls).toEqual([
      {
        name: ACCESS_COOKIE_NAME,
        value: "acc",
        options: expect.objectContaining({
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/",
        }),
      },
      {
        name: REFRESH_COOKIE_NAME,
        value: "ref",
        options: expect.objectContaining({
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/api/v1/auth",
        }),
      },
      {
        name: CSRF_COOKIE_NAME,
        value: "csrf",
        options: expect.objectContaining({
          httpOnly: false,
          sameSite: "lax",
          secure: true,
          path: "/",
        }),
      },
    ]);

    clearAuthCookies(res, { ...TEST_CONFIG, cookieSecure: true });
    expect(clearedCalls).toHaveLength(3);
    expect(clearedCalls.find((c) => c.name === REFRESH_COOKIE_NAME)?.options).toMatchObject({
      path: "/api/v1/auth",
      httpOnly: true,
      secure: true,
    });
  });

  it("builds, sets, and clears CSRF/auth cookies without JWT secrets in process.env", () => {
    const prevAccess = process.env.JWT_ACCESS_SECRET;
    const prevRefresh = process.env.JWT_REFRESH_SECRET;
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.JWT_REFRESH_SECRET;

    try {
      const options = getCsrfCookieOptions();
      expect(options).toEqual({
        httpOnly: false,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const { res, cookieCalls, clearedCalls } = createMockResponse();
      setCsrfCookie(res, "csrf-bootstrap");
      expect(cookieCalls).toEqual([
        {
          name: CSRF_COOKIE_NAME,
          value: "csrf-bootstrap",
          options,
        },
      ]);

      clearAuthCookies(res);
      expect(clearedCalls).toHaveLength(3);
    } finally {
      if (prevAccess === undefined) {
        delete process.env.JWT_ACCESS_SECRET;
      } else {
        process.env.JWT_ACCESS_SECRET = prevAccess;
      }

      if (prevRefresh === undefined) {
        delete process.env.JWT_REFRESH_SECRET;
      } else {
        process.env.JWT_REFRESH_SECRET = prevRefresh;
      }
    }
  });
});

describe("CSRF and Origin middleware", () => {
  const csrfMiddleware = createVerifyOriginAndCsrf(() => ["http://localhost:5173"]);

  it("allows safe GET requests without Origin or CSRF header", () => {
    const req = createMockRequest({
      method: "GET",
      cookies: { [ACCESS_COOKIE_NAME]: "token" },
    });
    const next = vi.fn<NextFunction>();

    csrfMiddleware(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith();
  });

  it("rejects unsafe requests from disallowed Origins with 403 FORBIDDEN", () => {
    const req = createMockRequest({
      method: "POST",
      headers: { origin: "https://evil.example.com" },
    });
    const next = vi.fn<NextFunction>();

    csrfMiddleware(req, {} as Response, next);
    const err = next.mock.calls[0]?.[0] as unknown as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it("allows pre-auth POST without auth cookies when Origin is allowlisted", () => {
    const req = createMockRequest({
      method: "POST",
      originalUrl: "/api/v1/auth/login",
      headers: { origin: "http://localhost:5173" },
    });
    const next = vi.fn<NextFunction>();

    csrfMiddleware(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith();
  });

  it("requires matching x-csrf-token and apm_csrf cookie when auth cookie is present", () => {
    const missingHeaderReq = createMockRequest({
      method: "PATCH",
      headers: { origin: "http://localhost:5173" },
      cookies: { [ACCESS_COOKIE_NAME]: "jwt", [CSRF_COOKIE_NAME]: "csrf-123" },
    });
    const nextMissing = vi.fn<NextFunction>();
    csrfMiddleware(missingHeaderReq, {} as Response, nextMissing);
    expect(nextMissing.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    const mismatchReq = createMockRequest({
      method: "POST",
      originalUrl: "/api/v1/auth/refresh",
      headers: { origin: "http://localhost:5173", "x-csrf-token": "wrong-token" },
      cookies: { [REFRESH_COOKIE_NAME]: "refresh", [CSRF_COOKIE_NAME]: "csrf-123" },
    });
    const nextMismatch = vi.fn<NextFunction>();
    csrfMiddleware(mismatchReq, {} as Response, nextMismatch);
    expect(nextMismatch.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    const validReq = createMockRequest({
      method: "DELETE",
      headers: { origin: "http://localhost:5173", "x-csrf-token": "csrf-123" },
      cookies: { [ACCESS_COOKIE_NAME]: "jwt", [CSRF_COOKIE_NAME]: "csrf-123" },
    });
    const nextValid = vi.fn<NextFunction>();
    csrfMiddleware(validReq, {} as Response, nextValid);
    expect(nextValid).toHaveBeenCalledWith();
  });
});

describe("authenticate & verifySocketAuth", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = TEST_CONFIG.jwtAccessSecret;
    process.env.JWT_REFRESH_SECRET = TEST_CONFIG.jwtRefreshSecret;
    process.env.CORS_ORIGIN = "http://localhost:5173";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("attaches req.user for valid apm_access cookie and rejects missing cookies with 401", () => {
    const token = signAccessToken(USER_ALICE, TEST_CONFIG);
    const validReq = createMockRequest({ cookies: { [ACCESS_COOKIE_NAME]: token } });
    const nextValid = vi.fn<NextFunction>();

    authenticate(validReq, {} as Response, nextValid);
    expect(nextValid).toHaveBeenCalledWith();
    expect(validReq.user).toEqual(USER_ALICE);

    const missingReq = createMockRequest({});
    const nextMissing = vi.fn<NextFunction>();
    authenticate(missingReq, {} as Response, nextMissing);
    expect(nextMissing.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHENTICATED,
    });
  });

  it("verifies Socket.IO cookie handshake and rejects disallowed origins", async () => {
    const token = signAccessToken(USER_ALICE, TEST_CONFIG);

    await expect(
      verifySocketAuth(
        {
          cookieHeader: `foo=bar; ${ACCESS_COOKIE_NAME}=${encodeURIComponent(token)}`,
          origin: "http://localhost:5173",
        },
        TEST_CONFIG,
      ),
    ).resolves.toEqual(USER_ALICE);

    await expect(
      verifySocketAuth(
        {
          cookieHeader: `${ACCESS_COOKIE_NAME}=${token}`,
          origin: "https://attacker.example",
        },
        TEST_CONFIG,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: ERROR_CODES.FORBIDDEN });

    await expect(verifySocketAuth({}, TEST_CONFIG)).rejects.toMatchObject({
      statusCode: 401,
      code: ERROR_CODES.UNAUTHENTICATED,
    });
  });
});

describe("RBAC policy helpers & middlewares", () => {
  it("validates UUID parameters and throws 400 VALIDATION_ERROR on malformed IDs", () => {
    expect(parseUuidParam(PROJECT_ALPHA_ID, "projectId")).toBe(PROJECT_ALPHA_ID);
    expect(() => parseUuidParam("not-a-uuid", "projectId")).toThrowError(
      expect.objectContaining({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR }),
    );
  });

  it("enforces project role checks (OWNER vs MEMBER)", () => {
    expect(() => assertProjectRole("OWNER", ["OWNER"])).not.toThrow();
    expect(() => assertProjectRole("MEMBER", ["OWNER"])).toThrowError(
      expect.objectContaining({ statusCode: 403, code: ERROR_CODES.FORBIDDEN }),
    );
  });

  it("enforces Human ADR-004 task deletion policy (OWNER or creator only)", () => {
    // OWNER can delete anyone's task
    expect(
      canDeleteTask({ userId: USER_ALICE.id, role: "OWNER" }, { createdBy: USER_BOB_ID }),
    ).toBe(true);
    expect(canDeleteTask({ userId: USER_ALICE.id, role: "OWNER" }, { createdBy: null })).toBe(true);

    // Creator MEMBER can delete own task
    expect(canDeleteTask({ userId: USER_BOB_ID, role: "MEMBER" }, { createdBy: USER_BOB_ID })).toBe(
      true,
    );

    // Non-creator MEMBER cannot delete another member's or orphaned task
    expect(
      canDeleteTask({ userId: USER_BOB_ID, role: "MEMBER" }, { createdBy: USER_ALICE.id }),
    ).toBe(false);
    expect(canDeleteTask({ userId: USER_BOB_ID, role: "MEMBER" }, { createdBy: null })).toBe(false);

    expect(() =>
      assertCanDeleteTask({ userId: USER_BOB_ID, role: "MEMBER" }, { createdBy: USER_ALICE.id }),
    ).toThrowError(expect.objectContaining({ statusCode: 403, code: ERROR_CODES.FORBIDDEN }));
  });

  it("enforces comment edit (author only) and delete (OWNER or author) policies", () => {
    expect(canEditComment({ userId: USER_BOB_ID }, { authorId: USER_BOB_ID })).toBe(true);
    expect(canEditComment({ userId: USER_ALICE.id }, { authorId: USER_BOB_ID })).toBe(false);
    expect(() =>
      assertCanEditComment({ userId: USER_ALICE.id }, { authorId: USER_BOB_ID }),
    ).toThrowError(expect.objectContaining({ statusCode: 403, code: ERROR_CODES.FORBIDDEN }));

    expect(
      canDeleteComment({ userId: USER_ALICE.id, role: "OWNER" }, { authorId: USER_BOB_ID }),
    ).toBe(true);
    expect(
      canDeleteComment({ userId: USER_BOB_ID, role: "MEMBER" }, { authorId: USER_BOB_ID }),
    ).toBe(true);
    expect(
      canDeleteComment({ userId: USER_CAROL_ID, role: "MEMBER" }, { authorId: USER_BOB_ID }),
    ).toBe(false);
    expect(() =>
      assertCanDeleteComment({ userId: USER_CAROL_ID, role: "MEMBER" }, { authorId: USER_BOB_ID }),
    ).toThrowError(expect.objectContaining({ statusCode: 403, code: ERROR_CODES.FORBIDDEN }));
  });

  it("resolves project membership and attaches req.projectContext in middlewares", async () => {
    const dbMember = createQueuedDbExecutor([
      [{ projectId: PROJECT_ALPHA_ID }],
      [{ role: "MEMBER" }],
    ]);
    const req = createMockRequest({
      params: { columnId: COLUMN_ID },
      user: { id: USER_BOB_ID, email: "bob@apm.local", name: "Bob Member" },
    });
    const next = vi.fn<NextFunction>();

    await requireProjectMember("column", "columnId", dbMember)(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.projectContext).toEqual({ projectId: PROJECT_ALPHA_ID, role: "MEMBER" });
  });

  it("rejects non-members with 403 and MEMBER on OWNER-only column routes with 403", async () => {
    const dbNonMember = createQueuedDbExecutor([[{ id: PROJECT_ALPHA_ID }], []]);
    const nonMemberReq = createMockRequest({
      params: { projectId: PROJECT_ALPHA_ID },
      user: { id: USER_CAROL_ID, email: "carol@apm.local", name: "Carol Outsider" },
    });
    const nextNonMember = vi.fn<NextFunction>();
    await requireProjectMember("project", "projectId", dbNonMember)(
      nonMemberReq,
      {} as Response,
      nextNonMember,
    );
    expect(nextNonMember.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    const dbMemberRole = createQueuedDbExecutor([
      [{ projectId: PROJECT_ALPHA_ID }],
      [{ role: "MEMBER" }],
    ]);
    const memberRoleReq = createMockRequest({
      params: { columnId: COLUMN_ID },
      user: { id: USER_BOB_ID, email: "bob@apm.local", name: "Bob Member" },
    });
    const nextMemberRole = vi.fn<NextFunction>();
    await requireProjectRole(
      "column",
      ["OWNER"],
      "columnId",
      dbMemberRole,
    )(memberRoleReq, {} as Response, nextMemberRole);
    expect(nextMemberRole.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });
  });

  it("enforces requireTaskDeletePermission and comment permission middlewares", async () => {
    // Non-creator MEMBER cannot delete Alice's task
    const dbNonCreator = createQueuedDbExecutor([
      [{ id: TASK_ID, projectId: PROJECT_ALPHA_ID, createdBy: USER_ALICE.id }],
      [{ role: "MEMBER" }],
    ]);
    const reqNonCreator = createMockRequest({
      params: { taskId: TASK_ID },
      user: { id: USER_BOB_ID, email: "bob@apm.local", name: "Bob Member" },
    });
    const nextNonCreator = vi.fn<NextFunction>();
    await requireTaskDeletePermission("taskId", dbNonCreator)(
      reqNonCreator,
      {} as Response,
      nextNonCreator,
    );
    expect(nextNonCreator.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    // OWNER can delete Bob's task
    const dbOwner = createQueuedDbExecutor([
      [{ id: TASK_ID, projectId: PROJECT_ALPHA_ID, createdBy: USER_BOB_ID }],
      [{ role: "OWNER" }],
    ]);
    const reqOwner = createMockRequest({
      params: { taskId: TASK_ID },
      user: USER_ALICE,
    });
    const nextOwner = vi.fn<NextFunction>();
    await requireTaskDeletePermission("taskId", dbOwner)(reqOwner, {} as Response, nextOwner);
    expect(nextOwner).toHaveBeenCalledWith();
    expect(reqOwner.projectContext).toEqual({ projectId: PROJECT_ALPHA_ID, role: "OWNER" });

    // Non-author OWNER cannot edit Bob's comment
    const dbEditComment = createQueuedDbExecutor([
      [{ id: COMMENT_ID, authorId: USER_BOB_ID, projectId: PROJECT_ALPHA_ID }],
      [{ role: "OWNER" }],
    ]);
    const reqEditComment = createMockRequest({
      params: { commentId: COMMENT_ID },
      user: USER_ALICE,
    });
    const nextEditComment = vi.fn<NextFunction>();
    await requireCommentEditPermission("commentId", dbEditComment)(
      reqEditComment,
      {} as Response,
      nextEditComment,
    );
    expect(nextEditComment.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    // OWNER can delete Bob's comment
    const dbDeleteComment = createQueuedDbExecutor([
      [{ id: COMMENT_ID, authorId: USER_BOB_ID, projectId: PROJECT_ALPHA_ID }],
      [{ role: "OWNER" }],
    ]);
    const reqDeleteComment = createMockRequest({
      params: { commentId: COMMENT_ID },
      user: USER_ALICE,
    });
    const nextDeleteComment = vi.fn<NextFunction>();
    await requireCommentDeletePermission("commentId", dbDeleteComment)(
      reqDeleteComment,
      {} as Response,
      nextDeleteComment,
    );
    expect(nextDeleteComment).toHaveBeenCalledWith();
  });
});

describe("auth routes", () => {
  it("POST /api/v1/auth/logout returns 204 with no body and clears auth cookies", async () => {
    const router = createAuthRouter();
    const { res, clearedCalls } = createMockResponse();
    let statusCode: number | undefined;
    let sentBody: unknown = Symbol("unsent");
    let jsonBody: unknown = Symbol("unsent");

    const routeRes = Object.assign(res, {
      status(code: number) {
        statusCode = code;
        return routeRes;
      },
      send(body?: unknown) {
        sentBody = body;
        return routeRes;
      },
      json(body: unknown) {
        jsonBody = body;
        return routeRes;
      },
    }) as unknown as Response;

    const req = Object.assign(
      createMockRequest({
        method: "POST",
        originalUrl: "/api/v1/auth/logout",
        path: "/logout",
        headers: {
          origin: "http://localhost:5173",
          "x-csrf-token": "csrf-token",
        },
        cookies: {
          [ACCESS_COOKIE_NAME]: "acc",
          [CSRF_COOKIE_NAME]: "csrf-token",
        },
      }),
      { url: "/logout" },
    ) as unknown as Request;

    await new Promise<void>((resolve, reject) => {
      const next: NextFunction = (err?: unknown) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      };

      const origSend = routeRes.send.bind(routeRes);
      routeRes.send = ((body?: unknown) => {
        const result = origSend(body);
        resolve();
        return result;
      }) as Response["send"];

      router(req, routeRes, next);
    });

    expect(statusCode).toBe(204);
    expect(sentBody).toBeUndefined();
    expect(String(jsonBody)).toBe("Symbol(unsent)");
    expect(clearedCalls.map((c) => c.name)).toEqual([
      ACCESS_COOKIE_NAME,
      REFRESH_COOKIE_NAME,
      CSRF_COOKIE_NAME,
    ]);
  });
});
