import { ERROR_CODES, type ApiErrorBody } from "@apm/contracts";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, type ErrorDetail } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { getRequestId } from "./requestId.js";

interface NormalizedError {
  statusCode: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
}

function isMalformedJsonError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: unknown }).status === 400
  );
}

function normalizeError(err: unknown): NormalizedError {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    };
  }

  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Validation failed",
      details: err.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "root",
        message: issue.message,
      })),
    };
  }

  if (isMalformedJsonError(err)) {
    return {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Invalid JSON request body",
    };
  }

  return {
    statusCode: 500,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: "Internal server error",
  };
}

/**
 * Express fallback middleware converting unmatched routes into a uniform 404 AppError.
 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

/**
 * Global Express error-handling middleware returning the uniform ApiErrorBody envelope.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId = getRequestId(res);
  const normalized = normalizeError(err);

  if (normalized.statusCode >= 500) {
    logger.error(
      { err, requestId, method: req.method, path: req.originalUrl },
      "Unhandled server error",
    );
  } else {
    logger.warn(
      {
        code: normalized.code,
        statusCode: normalized.statusCode,
        requestId,
        path: req.originalUrl,
      },
      normalized.message,
    );
  }

  const body: ApiErrorBody = {
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details && normalized.details.length > 0
        ? { details: normalized.details }
        : {}),
      ...(requestId !== undefined ? { requestId } : {}),
    },
  };

  res.status(normalized.statusCode).json(body);
}
