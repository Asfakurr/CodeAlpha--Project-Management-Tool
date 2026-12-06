import { ERROR_CODES, type ErrorCode } from "@apm/contracts";

export interface ErrorDetail {
  field: string;
  message: string;
}

export interface AppErrorOptions {
  code: ErrorCode;
  statusCode: number;
  message: string;
  details?: ErrorDetail[];
  cause?: unknown;
}

/**
 * Operational application error mapped to the uniform API error envelope.
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ErrorDetail[];

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    if (options.details !== undefined) {
      this.details = options.details;
    }
  }

  static validation(message: string, details?: ErrorDetail[]): AppError {
    return new AppError({
      code: ERROR_CODES.VALIDATION_ERROR,
      statusCode: 400,
      message,
      details,
    });
  }

  static notFound(message = "Resource not found"): AppError {
    return new AppError({
      code: ERROR_CODES.NOT_FOUND,
      statusCode: 404,
      message,
    });
  }

  static internal(message = "Internal server error", cause?: unknown): AppError {
    return new AppError({
      code: ERROR_CODES.INTERNAL_ERROR,
      statusCode: 500,
      message,
      cause,
    });
  }
}
