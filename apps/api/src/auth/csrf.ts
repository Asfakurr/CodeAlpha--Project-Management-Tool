import { timingSafeEqual } from "node:crypto";
import { ERROR_CODES } from "@apm/contracts";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError } from "../lib/errors.js";
import { getCorsOrigins } from "./config.js";
import { ACCESS_COOKIE_NAME, CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from "./tokens.js";

const UNSAFE_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const AUTH_COOKIE_CSRF_PATHS = new Set(["/api/v1/auth/refresh", "/api/v1/auth/logout"]);

function tokensMatch(headerToken: unknown, cookieToken: unknown): boolean {
  if (typeof headerToken !== "string" || typeof cookieToken !== "string") {
    return false;
  }

  const trimmedHeader = headerToken.trim();
  const trimmedCookie = cookieToken.trim();
  if (trimmedHeader.length === 0 || trimmedCookie.length === 0) {
    return false;
  }

  const headerBuffer = Buffer.from(trimmedHeader, "utf8");
  const cookieBuffer = Buffer.from(trimmedCookie, "utf8");
  if (headerBuffer.length !== cookieBuffer.length) {
    return false;
  }

  return timingSafeEqual(headerBuffer, cookieBuffer);
}

/**
 * Creates a configurable Origin + double-submit CSRF verification middleware.
 */
export function createVerifyOriginAndCsrf(
  resolveCorsOrigins: () => string[] = getCorsOrigins,
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const method = req.method.toUpperCase();
      const isUnsafeMethod = UNSAFE_HTTP_METHODS.has(method);
      const requestPath = req.originalUrl.split("?")[0] ?? req.path;
      const isRefreshOrLogout = AUTH_COOKIE_CSRF_PATHS.has(requestPath);

      if (isUnsafeMethod) {
        const originHeader = req.header("origin")?.trim();
        if (originHeader) {
          const allowedOrigins = resolveCorsOrigins();
          if (!allowedOrigins.includes(originHeader)) {
            throw new AppError({
              code: ERROR_CODES.FORBIDDEN,
              statusCode: 403,
              message: "Origin is not allowed",
            });
          }
        }
      }

      const cookies = (req.cookies ?? {}) as Record<string, unknown>;
      const hasAccessCookie =
        typeof cookies[ACCESS_COOKIE_NAME] === "string" && cookies[ACCESS_COOKIE_NAME].length > 0;
      const hasRefreshCookie =
        typeof cookies[REFRESH_COOKIE_NAME] === "string" &&
        cookies[REFRESH_COOKIE_NAME].length > 0;

      if ((isUnsafeMethod || isRefreshOrLogout) && (hasAccessCookie || hasRefreshCookie)) {
        const csrfHeader = req.header("x-csrf-token");
        const csrfCookie = cookies[CSRF_COOKIE_NAME];
        if (!tokensMatch(csrfHeader, csrfCookie)) {
          throw new AppError({
            code: ERROR_CODES.FORBIDDEN,
            statusCode: 403,
            message: "Invalid or missing CSRF token",
          });
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Middleware enforcing Origin allowlist checks on unsafe methods and double-submit
 * CSRF header (`x-csrf-token`) validation whenever auth cookies are present.
 */
export const verifyOriginAndCsrf: RequestHandler = createVerifyOriginAndCsrf();
