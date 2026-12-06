import { createApp } from "./app.js";
import { closeDbPool } from "./db/client.js";
import { parseEnv } from "./lib/env.js";
import { logger } from "./lib/logger.js";
import { Server } from "socket.io";
import { createRealtimeGateway } from "./realtime/gateway.js";
import { getAuthConfig } from "./auth/index.js";
import { setRealtimeGateway } from "./realtime/index.js";

const env = parseEnv();
const app = createApp({ corsOrigin: env.CORS_ORIGIN });

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, "API server listening");
});

const io = new Server(server, {
  cors: {
    origin: getAuthConfig().corsOrigins,
    credentials: true,
  },
});

const realtimeGateway = createRealtimeGateway({ io, authConfig: getAuthConfig() });
setRealtimeGateway(realtimeGateway);
realtimeGateway.setup(io);

let isShuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, "Shutting down API server");
  server.close((err) => {
    void (async () => {
      let exitCode = 0;

      if (err) {
        logger.error({ err }, "Error during API server shutdown");
        exitCode = 1;
      }

      try {
        await closeDbPool();
      } catch (poolErr) {
        logger.error({ err: poolErr }, "Error closing database connection pool");
        exitCode = 1;
      }

      if (exitCode === 0) {
        logger.info("API server closed cleanly");
      }
      process.exit(exitCode);
    })();
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
