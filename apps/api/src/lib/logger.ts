import pino, { type Logger, type LoggerOptions } from "pino";

export const LOGGER_REDACT_PATHS: string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  "*.password",
  "*.token",
];

/**
 * Creates a structured Pino logger with sensitive field redaction.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const defaultLevel = process.env.NODE_ENV === "test" ? "silent" : "info";

  return pino({
    level: options.level ?? defaultLevel,
    redact: {
      paths: LOGGER_REDACT_PATHS,
      censor: "[REDACTED]",
    },
    ...options,
  });
}

export const logger = createLogger();
