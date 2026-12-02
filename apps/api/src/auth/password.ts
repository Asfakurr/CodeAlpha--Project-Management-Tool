import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { AppError } from "../lib/errors.js";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SALT_LENGTH_BYTES = 16;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const MAX_PASSWORD_LENGTH = 128;
const MAX_ALLOWED_N = 1 << 20;

function deriveScryptKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  cost: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      { N: cost.N, r: cost.r, p: cost.p, maxmem: SCRYPT_MAXMEM },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

/**
 * Hashes a plaintext password using Node `crypto.scrypt` with a 16-byte random salt.
 * Enforces the 128-character maximum password length boundary.
 */
export async function hashPassword(plain: string): Promise<string> {
  if (plain.length === 0 || plain.length > MAX_PASSWORD_LENGTH) {
    throw AppError.validation(`Password must be between 1 and ${MAX_PASSWORD_LENGTH} characters`, [
      {
        field: "password",
        message: `Password must be between 1 and ${MAX_PASSWORD_LENGTH} characters`,
      },
    ]);
  }

  const salt = randomBytes(SALT_LENGTH_BYTES);
  const derivedKey = await deriveScryptKey(plain, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });

  const saltHex = salt.toString("hex");
  const keyHex = derivedKey.toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${keyHex}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt` hash using constant-time comparison.
 */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  if (plain.length === 0 || plain.length > MAX_PASSWORD_LENGTH) {
    return false;
  }

  const parts = stored.split("$");
  if (parts.length !== 6) {
    return false;
  }

  const [algorithm, nStr, rStr, pStr, saltHex, expectedKeyHex] = parts;
  if (
    algorithm !== "scrypt" ||
    !nStr ||
    !rStr ||
    !pStr ||
    !saltHex ||
    !expectedKeyHex
  ) {
    return false;
  }

  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N <= 1 ||
    N > MAX_ALLOWED_N ||
    (N & (N - 1)) !== 0 ||
    r <= 0 ||
    p <= 0
  ) {
    return false;
  }

  if (saltHex.length % 2 !== 0 || expectedKeyHex.length % 2 !== 0) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expectedKey = Buffer.from(expectedKeyHex, "hex");
  if (salt.length === 0 || expectedKey.length === 0) {
    return false;
  }

  try {
    const derivedKey = await deriveScryptKey(plain, salt, expectedKey.length, { N, r, p });
    if (derivedKey.length !== expectedKey.length) {
      return false;
    }

    return timingSafeEqual(derivedKey, expectedKey);
  } catch {
    return false;
  }
}
