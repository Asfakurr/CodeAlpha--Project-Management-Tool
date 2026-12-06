import type { Socket } from "socket.io-client";

export const REALTIME_SOCKET_PATH = "/socket.io";

/**
 * Resolves the Socket.IO server origin from the existing `VITE_API_BASE_URL`
 * convention. Values such as `/api/v1` (same-origin, relative) or
 * `http://localhost:4001/api/v1` (absolute) both resolve to a socket origin: the
 * API origin when present, otherwise the current browser origin (same-origin
 * realtime endpoint, e.g. behind the Vite dev proxy).
 */
export function resolveRealtimeSocketUrl(): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "/api/v1").replace(/\/+$/, "");
  const apiOrigin = base.includes("/api/") ? base.slice(0, base.indexOf("/api/")) : base;

  if (/^https?:\/\//i.test(apiOrigin)) {
    try {
      const url = new URL(apiOrigin);
      return `${url.protocol}//${url.host}`;
    } catch {
      return apiOrigin;
    }
  }

  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }

  return apiOrigin;
}

export interface RealtimeConnectionOptions {
  withCredentials: boolean;
  transports: Array<"websocket" | "polling">;
  reconnection: boolean;
}

export function createRealtimeConnectionOptions(): RealtimeConnectionOptions {
  return {
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
  };
}

export type RealtimeSocket = Socket;
