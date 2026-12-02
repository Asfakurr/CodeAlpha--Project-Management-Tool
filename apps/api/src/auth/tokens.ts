import { createHash, randomBytes } from "node:crypto";
import { ERROR_CODES } from "@apm/contracts";
import type { CookieOptions, Response } from "express";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { AppError } from "../lib/errors.js";
import { getAuthConfig, type AuthConfig } from "./config.js";

export const ACCESS_COOKIE_NAME = "apm_access";
export const REFRESH_COOKIE_NAME = "apm_refresh";
export const CSRF_COOKIE_NAME = "apm_csrf";

export type ProjectRole = "OWNER" | "MEMBER";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

interface AccessTokenClaims extends JwtPayload {
  sub: string;
  email: string;
  name: string;
  typ: "access";
}

function parseDurationToMs(rawDuration: string, fallbackMs: number): number {
  const match = /^(\d+)(ms|s|m|h|d)$/i.exec(rawDuration.trim());
  if (!match) {
    const numeric = Number(rawDuration);
    return Number.isFinite(numeric) && numeric > 0 ? numeric * 1000 : fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) {
    return fallbackMs;
  }

  switch (unit) {
    case "ms":
      return amount;
    case "s":
      return amount * 1000;
    case "m":
      return amount * 60 * 1000;
    case "h":
      return amount * 60 * 60 * 1000;
    case "d":
      return amount * 24 * 60 * 60 * 1000;
    default:
      return fallbackMs;
  }
}

/**
 * Signs a short-lived HS256 access JWT carrying `sub`, `email`, `name`, and `typ: "access"`.
 */
export function signAccessToken(user: AuthUser, config: AuthConfig = getAuthConfig()): string {
  const payload = {
    email: user.email,
    name: user.name,
    typ: "access" as const,
  };

  const options: SignOptions = {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: config.jwtAccessExpiresIn as SignOptions["expiresIn"],
  };

  return jwt.sign(payload, config.jwtAccessSecret, options);
}

/**
 * Verifies an HS256 access JWT and extracts the authenticated user claims.
 * Throws `401 UNAUTHENTICATED` on missing, invalid, tampered, or expired tokens.
 */
export function verifyAccessToken(
  token: string,
  config: AuthConfig = getAuthConfig(),
): AuthUser {
  try {
    const decoded = jwt.verify(token, config.jwtAccessSecret, {
      algorithms: ["HS256"],
    });

    if (typeof decoded !== "object" || decoded === null) {
      throw new Error("Invalid token payload");
    }

    const claims = decoded as Partial<AccessTokenClaims>;
    if (
      claims.typ !== "access" ||
      typeof claims.sub !== "string" ||
      claims.sub.length === 0 ||
      typeof claims.email !== "string" ||
      claims.email.length === 0 ||
      typeof claims.name !== "string" ||
      claims.name.length === 0
    ) {
      throw new Error("Missing required access token claims");
    }

    return {
      id: claims.sub,
      email: claims.email,
      name: claims.name,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }

    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Authentication required",
      cause: err,
    });
  }
}

/**
 * Generates a cryptographically random opaque refresh token.
 */
export function generateRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

/**
 * Hashes a raw refresh token using SHA-256 hex digest for DB storage/lookup.
 */
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Generates a cryptographically random double-submit CSRF token.
 */
export function generateCsrfToken(): string {
  return randomBytes(32).toString("base64url");
}

export function getAccessCookieOptions(config: AuthConfig = getAuthConfig()): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: parseDurationToMs(config.jwtAccessExpiresIn, 15 * 60 * 1000),
  };
}

export function getRefreshCookieOptions(config: AuthConfig = getAuthConfig()): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/api/v1/auth",
    maxAge: config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

export function getCsrfCookieOptions(config: AuthConfig = getAuthConfig()): CookieOptions {
  return {
    httpOnly: false,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

/**
 * Sets `apm_access`, `apm_refresh`, and `apm_csrf` cookies on the response.
 */
export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string; csrfToken: string },
  config: AuthConfig = getAuthConfig(),
): void {
  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, getAccessCookieOptions(config));
  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, getRefreshCookieOptions(config));
  res.cookie(CSRF_COOKIE_NAME, tokens.csrfToken, getCsrfCookieOptions(config));
}

/**
 * Sets only the readable `apm_csrf` cookie for pre-auth double-submit bootstrap.
 */
export function setCsrfCookie(
  res: Response,
  csrfToken: string,
  config: AuthConfig = getAuthConfig(),
): void {
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(config));
}

/**
 * Clears all authentication and CSRF cookies using matching cookie paths/attributes.
 */
export function clearAuthCookies(res: Response, config: AuthConfig = getAuthConfig()): void {
  const accessOptions = getAccessCookieOptions(config);
  const refreshOptions = getRefreshCookieOptions(config);
  const csrfOptions = getCsrfCookieOptions(config);

  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: accessOptions.httpOnly,
    sameSite: accessOptions.sameSite,
    secure: accessOptions.secure,
    path: accessOptions.path,
  });
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: refreshOptions.httpOnly,
    sameSite: refreshOptions.sameSite,
    secure: refreshOptions.secure,
    path: refreshOptions.path,
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: csrfOptions.httpOnly,
    sameSite: csrfOptions.sameSite,
    secure: csrfOptions.secure,
    path: csrfOptions.path,
  });
}
