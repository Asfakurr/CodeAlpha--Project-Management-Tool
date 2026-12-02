import type { HealthResponse } from "@apm/contracts";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { createAuthRouter, verifyOriginAndCsrf } from "./auth/index.js";
import { checkDbHealth } from "./db/client.js";
import { parseEnv } from "./lib/env.js";
import { logger } from "./lib/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware } from "./middleware/requestId.js";

export type DbHealthStatus = HealthResponse["db"];

export interface AppDependencies {
  checkDbHealth?: () => Promise<DbHealthStatus>;
  corsOrigin?: string;
}

function resolveCorsOrigin(rawOrigin: string): string | string[] {
  const origins = rawOrigin
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    return "http://localhost:5173";
  }

  if (origins.length === 1 && origins[0] !== undefined) {
    return origins[0];
  }

  return origins;
}

/**
 * Constructs and configures the Express application with Wave 0/1 middleware, health, and auth routes.
 */
export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const resolveDbHealth = deps.checkDbHealth ?? checkDbHealth;
  const corsOrigin = deps.corsOrigin ?? parseEnv().CORS_ORIGIN;

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: resolveCorsOrigin(corsOrigin),
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());

  app.use("/api/v1", verifyOriginAndCsrf);

  app.get("/api/v1/health", async (_req, res) => {
    let db: DbHealthStatus;
    try {
      db = await resolveDbHealth();
    } catch (err) {
      logger.error({ err }, "Database health check failed");
      db = "down";
    }

    const data: HealthResponse = {
      status: db === "down" ? "degraded" : "ok",
      db,
    };

    res.status(db === "down" ? 503 : 200).json({ data });
  });

  app.use("/api/v1/auth", createAuthRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
