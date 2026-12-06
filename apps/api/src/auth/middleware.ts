import { ERROR_CODES } from "@apm/contracts";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { getAuthConfig, getCorsOrigins, type AuthConfig } from "./config.js";
import type { ProjectContext } from "./rbac.js";
import { ACCESS_COOKIE_NAME, verifyAccessToken, type AuthUser } from "./tokens.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      projectContext?: ProjectContext;
    }
  }
}

export interface SocketHandshakeAuthInput {
  cookieHeader?: string;
  origin?: string;
}

function parseCookieHeader(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const segment of cookieHeader.split(";")) {
    const separatorIdx = segment.indexOf("=");
    if (separatorIdx <= 0) {
      continue;
    }

    const name = segment.slice(0, separatorIdx).trim();
    const rawValue = segment.slice(separatorIdx + 1).trim();
    if (!name) {
      continue;
    }

    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

/**
 * Express middleware authenticating requests from the `apm_access` HttpOnly cookie JWT
 * and attaching `req.user`. Throws `401 UNAUTHENTICATED` when missing, expired, or invalid.
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  try {
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const token = cookies[ACCESS_COOKIE_NAME];
    if (typeof token !== "string" || token.trim().length === 0) {
      throw new AppError({
        code: ERROR_CODES.UNAUTHENTICATED,
        statusCode: 401,
        message: "Authentication required",
      });
    }

    req.user = verifyAccessToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Authenticates a Socket.IO handshake using the `apm_access` HttpOnly cookie
 * and validates the `Origin` header against `CORS_ORIGIN`.
 *
 * Ordering is intentional: authentication (401) is checked before the origin
 * allowlist (403) so unauthenticated handshakes never reveal origin policy.
 * A missing `Origin` is rejected with 403 once credentials are present.
 */
export async function verifySocketAuth(
  handshake: SocketHandshakeAuthInput,
  config?: AuthConfig,
): Promise<AuthUser> {
  const cookieHeader = handshake.cookieHeader?.trim();
  if (!cookieHeader) {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Authentication required",
    });
  }

  const cookies = parseCookieHeader(cookieHeader);
  const accessToken = cookies[ACCESS_COOKIE_NAME];
  if (!accessToken) {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Authentication required",
    });
  }

  const origin = handshake.origin?.trim();
  const allowedOrigins = config ? config.corsOrigins : getCorsOrigins();
  if (!origin || !allowedOrigins.includes(origin)) {
    throw new AppError({
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      message: "WebSocket origin is not allowed",
    });
  }

  return verifyAccessToken(accessToken, config ?? getAuthConfig());
}
