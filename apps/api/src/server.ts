import { createApp } from "./app.js";
import { parseEnv } from "./lib/env.js";
import { logger } from "./lib/logger.js";

const env = parseEnv();
const app = createApp({ corsOrigin: env.CORS_ORIGIN });

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, "API server listening");
});

let isShuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, "Shutting down API server");
  server.close((err) => {
    if (err) {
      logger.error({ err }, "Error during API server shutdown");
      process.exit(1);
    }
    logger.info("API server closed cleanly");
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
