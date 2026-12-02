import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(1).optional(),
  JWT_REFRESH_SECRET: z.string().min(1).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default("15m"),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).default(7),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
});

export type Env = z.infer<typeof envSchema>;

function emptyToUndefined(value: string | undefined): string | undefined {
  return value === "" ? undefined : value;
}

/**
 * Parses and validates runtime environment variables using Zod.
 */
export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): Env {
  const normalized: Record<string, string | undefined> = {
    ...rawEnv,
    DATABASE_URL: emptyToUndefined(rawEnv.DATABASE_URL),
    JWT_ACCESS_SECRET: emptyToUndefined(rawEnv.JWT_ACCESS_SECRET),
    JWT_REFRESH_SECRET: emptyToUndefined(rawEnv.JWT_REFRESH_SECRET),
  };
  return envSchema.parse(normalized);
}
