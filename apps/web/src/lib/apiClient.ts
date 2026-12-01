import { ApiErrorBodySchema, ERROR_CODES, type ApiErrorBody } from "@apm/contracts";

export type ApiErrorDetail = NonNullable<ApiErrorBody["error"]["details"]>[number];

export interface ApiErrorOptions {
  status: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
  requestId?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];
  readonly requestId?: string;

  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api/v1").replace(/\/+$/, "");

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

function isBodyInitLike(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    value instanceof FormData ||
    value instanceof Blob ||
    value instanceof URLSearchParams ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  );
}

async function normalizeApiError(response: Response): Promise<ApiError> {
  let rawBody: unknown = null;
  try {
    rawBody = await response.json();
  } catch {
    rawBody = null;
  }

  const parsed = ApiErrorBodySchema.safeParse(rawBody);
  if (parsed.success) {
    return new ApiError({
      status: response.status,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      details: parsed.data.error.details,
      requestId: parsed.data.error.requestId,
    });
  }

  return new ApiError({
    status: response.status,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: response.statusText || `Request failed with status ${response.status}`,
  });
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { body, headers: customHeaders, credentials, ...rest } = options;
  const headers = new Headers(customHeaders);

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (isBodyInitLike(body)) {
      serializedBody = body;
    } else {
      serializedBody = JSON.stringify(body);
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    }
  }

  const response = await fetch(buildUrl(path), {
    ...rest,
    headers,
    body: serializedBody,
    credentials: credentials ?? "include",
  });

  if (!response.ok) {
    throw await normalizeApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
