import {
  ApiErrorBodySchema,
  ERROR_CODES,
  type ApiErrorBody,
  type CsrfTokenResponse,
} from "@apm/contracts";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api/v1").replace(/\/+$/, "");
const CSRF_COOKIE_NAME = "apm_csrf";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly details?: ApiErrorBody["error"]["details"];

  constructor(options: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: ApiErrorBody["error"]["details"];
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function normalizeApiError(
  status: number,
  body: unknown,
  fallbackMessage: string,
): ApiError {
  const parsed = ApiErrorBodySchema.safeParse(body);
  if (parsed.success) {
    return new ApiError({
      status,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      requestId: parsed.data.error.requestId,
      details: parsed.data.error.details,
    });
  }

  return new ApiError({
    status,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: fallbackMessage,
  });
}

let inFlightCsrf: Promise<string | null> | null = null;
let inFlightRefresh: Promise<boolean> | null = null;

async function ensureCsrfToken(): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE_NAME);
  if (existing) {
    return existing;
  }

  if (!inFlightCsrf) {
    inFlightCsrf = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/csrf`, {
          method: "GET",
          credentials: "include",
        });
        if (!res.ok) {
          return null;
        }
        const json = (await res.json()) as { data?: CsrfTokenResponse };
        return readCookie(CSRF_COOKIE_NAME) ?? json.data?.csrfToken ?? null;
      } catch {
        return null;
      } finally {
        inFlightCsrf = null;
      }
    })();
  }

  return inFlightCsrf;
}

async function refreshAuthSession(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const csrfToken = await ensureCsrfToken();
        const headers = new Headers({
          Accept: "application/json",
        });
        if (csrfToken) {
          headers.set("x-csrf-token", csrfToken);
        }
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers,
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }

  return inFlightRefresh;
}

function shouldSkipRefresh(path: string): boolean {
  return (
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/refresh")
  );
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  retryOnUnauthorized = true,
): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (UNSAFE_METHODS.has(method)) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers.set("x-csrf-token", csrfToken);
    }
  }

  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...init,
    method,
    credentials: "include",
    headers,
  });

  if (response.status === 401 && retryOnUnauthorized && !shouldSkipRefresh(normalizedPath)) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      return apiFetch<T>(normalizedPath, init, false);
    }
  }

  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json") ? await response.json() : null;

  if (!response.ok) {
    throw normalizeApiError(
      response.status,
      body,
      response.statusText || `Request failed with status ${response.status}`,
    );
  }

  if (body && typeof body === "object" && "data" in body) {
    return (body as { data: T }).data;
  }

  return body as T;
}
