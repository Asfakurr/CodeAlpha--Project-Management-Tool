import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parses and validates runtime environment variables using Zod.
 */
export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): Env {
  const normalized: Record<string, string | undefined> = {
    ...rawEnv,
    DATABASE_URL: rawEnv.DATABASE_URL === "" ? undefined : rawEnv.DATABASE_URL,
  };
  return envSchema.parse(normalized);
}
