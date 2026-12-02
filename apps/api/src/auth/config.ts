import { AppError } from "../lib/errors.js";

const DEFAULT_CORS_ORIGIN = "http://localhost:5173";
const DEFAULT_ACCESS_EXPIRES_IN = "15m";
const DEFAULT_REFRESH_EXPIRES_DAYS = 7;
const MIN_PRODUCTION_SECRET_LENGTH = 32;

export interface CookieConfig {
  cookieSecure: boolean;
  jwtRefreshExpiresDays: number;
  corsOrigins: string[];
}

export interface AuthConfig extends CookieConfig {
  nodeEnv: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
}

/**
 * Parses a comma-separated CORS origin allowlist from environment variables.
 */
export function getCorsOrigins(rawEnv: Record<string, string | undefined> = process.env): string[] {
  const rawOrigin = rawEnv.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN;
  const origins = rawOrigin
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return origins.length > 0 ? origins : [DEFAULT_CORS_ORIGIN];
}

function parseSecret(name: string, value: string | undefined, nodeEnv: string): string {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) {
    throw AppError.internal(`${name} is not configured`);
  }

  if (nodeEnv === "production" && trimmed.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw AppError.internal(
      `${name} must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
    );
  }

  return trimmed;
}

function parseRefreshExpiresDays(rawValue: string | undefined): number {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return DEFAULT_REFRESH_EXPIRES_DAYS;
  }

  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw AppError.internal("JWT_REFRESH_EXPIRES_DAYS must be a positive integer");
  }

  return parsed;
}

/**
 * Parses cookie and CORS settings from environment variables without requiring JWT secrets.
 */
export function getCookieConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): CookieConfig {
  return {
    cookieSecure: rawEnv.COOKIE_SECURE?.trim() === "true",
    jwtRefreshExpiresDays: parseRefreshExpiresDays(rawEnv.JWT_REFRESH_EXPIRES_DAYS),
    corsOrigins: getCorsOrigins(rawEnv),
  };
}

/**
 * Parses and validates authentication configuration from environment variables.
 * Accepts an optional environment map for deterministic testing.
 */
export function getAuthConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): AuthConfig {
  const nodeEnv = rawEnv.NODE_ENV?.trim() || "development";
  const jwtAccessSecret = parseSecret("JWT_ACCESS_SECRET", rawEnv.JWT_ACCESS_SECRET, nodeEnv);
  const jwtRefreshSecret = parseSecret("JWT_REFRESH_SECRET", rawEnv.JWT_REFRESH_SECRET, nodeEnv);
  const jwtAccessExpiresIn = rawEnv.JWT_ACCESS_EXPIRES_IN?.trim() || DEFAULT_ACCESS_EXPIRES_IN;
  const cookieConfig = getCookieConfig(rawEnv);

  return {
    nodeEnv,
    jwtAccessSecret,
    jwtRefreshSecret,
    jwtAccessExpiresIn,
    ...cookieConfig,
  };
}
