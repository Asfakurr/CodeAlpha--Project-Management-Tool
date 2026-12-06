import { createContext, useContext } from "react";
import type { Socket } from "socket.io-client";

export interface RealtimeContextValue {
  socket: Socket | null;
}

export const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error("useRealtime must be used within RealtimeProvider");
  }
  return ctx;
}
