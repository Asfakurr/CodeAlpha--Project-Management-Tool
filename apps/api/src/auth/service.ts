import {
  ERROR_CODES,
  type LoginRequest,
  type RegisterRequest,
  type UserPublic,
} from "@apm/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, withTransaction } from "../db/client.js";
import { refreshTokens, users, type UserRow } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { getAuthConfig, type AuthConfig } from "./config.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  generateCsrfToken,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  type AuthUser,
} from "./tokens.js";

export interface AuthSessionResult {
  user: UserPublic;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
  };
}

/**
 * Projects a database `UserRow` to the public API contract, stripping `passwordHash`.
 */
export function toUserPublic(row: UserRow): UserPublic {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function getRefreshExpiresAt(config: AuthConfig, now = new Date()): Date {
  return new Date(now.getTime() + config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000);
}

function isPgUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }

  const record = err as { code?: unknown; cause?: unknown };
  if (record.code === "23505") {
    return true;
  }

  if (typeof record.cause === "object" && record.cause !== null) {
    return (record.cause as { code?: unknown }).code === "23505";
  }

  return false;
}

function buildSessionTokens(user: AuthUser, config: AuthConfig) {
  const accessToken = signAccessToken(user, config);
  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);
  const csrfToken = generateCsrfToken();

  return {
    accessToken,
    refreshToken,
    refreshTokenHash,
    csrfToken,
  };
}

/**
 * Registers a new user account, hashes the password with `scrypt`, and issues an initial session.
 */
export async function registerUser(
  input: RegisterRequest,
  config: AuthConfig = getAuthConfig(),
): Promise<AuthSessionResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedName = input.name.trim();
  const passwordHash = await hashPassword(input.password);

  try {
    return await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`lower(${users.email})`, normalizedEmail))
        .limit(1);

      if (existing) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT,
          statusCode: 409,
          message: "An account with this email already exists",
        });
      }

      const [createdUser] = await tx
        .insert(users)
        .values({
          name: normalizedName,
          email: normalizedEmail,
          passwordHash,
        })
        .returning();

      if (!createdUser) {
        throw AppError.internal("Failed to create user account");
      }

      const tokens = buildSessionTokens(toAuthUser(createdUser), config);
      await tx.insert(refreshTokens).values({
        userId: createdUser.id,
        tokenHash: tokens.refreshTokenHash,
        expiresAt: getRefreshExpiresAt(config),
      });

      return {
        user: toUserPublic(createdUser),
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        csrfToken: tokens.csrfToken,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new AppError({
        code: ERROR_CODES.CONFLICT,
        statusCode: 409,
        message: "An account with this email already exists",
        cause: err,
      });
    }
    throw err;
  }
}

/**
 * Authenticates a user by normalized lowercase email and password, issuing a new session.
 */
export async function loginUser(
  input: LoginRequest,
  config: AuthConfig = getAuthConfig(),
): Promise<AuthSessionResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const db = getDb();

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.email})`, normalizedEmail))
    .limit(1);

  if (!userRow) {
    throw new AppError({
      code: ERROR_CODES.INVALID_CREDENTIALS,
      statusCode: 401,
      message: "Invalid email or password",
    });
  }

  const passwordValid = await verifyPassword(input.password, userRow.passwordHash);
  if (!passwordValid) {
    throw new AppError({
      code: ERROR_CODES.INVALID_CREDENTIALS,
      statusCode: 401,
      message: "Invalid email or password",
    });
  }

  const tokens = buildSessionTokens(toAuthUser(userRow), config);
  await db.insert(refreshTokens).values({
    userId: userRow.id,
    tokenHash: tokens.refreshTokenHash,
    expiresAt: getRefreshExpiresAt(config),
  });

  return {
    user: toUserPublic(userRow),
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    csrfToken: tokens.csrfToken,
  };
}

type RefreshTxOutcome =
  | { status: "ok"; session: AuthSessionResult }
  | { status: "missing" }
  | { status: "reused" }
  | { status: "expired" };

/**
 * Rotates a refresh token inside a transaction with reuse detection.
 * If an already-revoked token is replayed, all active refresh tokens for the user are revoked.
 */
export async function refreshSession(
  rawRefreshToken: string | undefined,
  config: AuthConfig = getAuthConfig(),
): Promise<AuthSessionResult> {
  if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Refresh token is required",
    });
  }

  const tokenHash = hashRefreshToken(rawRefreshToken.trim());
  const now = new Date();

  const outcome = await withTransaction<RefreshTxOutcome>(async (tx) => {
    const [existingToken] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .for("update")
      .limit(1);

    if (!existingToken) {
      return { status: "missing" };
    }

    if (existingToken.revokedAt !== null) {
      // Reuse detected: revoke every active refresh token belonging to this user and commit.
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(eq(refreshTokens.userId, existingToken.userId), isNull(refreshTokens.revokedAt)),
        );
      return { status: "reused" };
    }

    if (existingToken.expiresAt.getTime() <= now.getTime()) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(eq(refreshTokens.id, existingToken.id));
      return { status: "expired" };
    }

    const [userRow] = await tx
      .select()
      .from(users)
      .where(eq(users.id, existingToken.userId))
      .limit(1);

    if (!userRow) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(eq(refreshTokens.id, existingToken.id));
      return { status: "missing" };
    }

    const tokens = buildSessionTokens(toAuthUser(userRow), config);
    const [insertedToken] = await tx
      .insert(refreshTokens)
      .values({
        userId: userRow.id,
        tokenHash: tokens.refreshTokenHash,
        expiresAt: getRefreshExpiresAt(config, now),
      })
      .returning({ id: refreshTokens.id });

    if (!insertedToken) {
      throw AppError.internal("Failed to rotate refresh token");
    }

    await tx
      .update(refreshTokens)
      .set({
        revokedAt: now,
        replacedById: insertedToken.id,
      })
      .where(eq(refreshTokens.id, existingToken.id));

    return {
      status: "ok",
      session: {
        user: toUserPublic(userRow),
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        csrfToken: tokens.csrfToken,
      },
    };
  });

  if (outcome.status === "reused") {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Refresh token reuse detected; session revoked",
    });
  }

  if (outcome.status !== "ok") {
    throw new AppError({
      code: ERROR_CODES.UNAUTHENTICATED,
      statusCode: 401,
      message: "Invalid or expired refresh token",
    });
  }

  return outcome.session;
}

/**
 * Revokes the presented refresh token if present. Safe and idempotent when unauthenticated.
 */
export async function logoutSession(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
    return;
  }

  const tokenHash = hashRefreshToken(rawRefreshToken.trim());
  const db = getDb();

  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)));
}

/**
 * Finds a user by ID and returns their public profile, or `null` if not found.
 */
export async function findUserById(userId: string): Promise<UserPublic | null> {
  const db = getDb();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return userRow ? toUserPublic(userRow) : null;
}

/**
 * Fetches a user by ID, throwing `404 NOT_FOUND` if the user does not exist.
 */
export async function getUserById(userId: string): Promise<UserPublic> {
  const user = await findUserById(userId);
  if (!user) {
    throw AppError.notFound("User not found");
  }
  return user;
}
