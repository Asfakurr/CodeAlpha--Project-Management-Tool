import { createContext, useContext } from "react";

export interface ToastInput {
  id?: string;
  title: string;
  message?: string;
  variant?: "info" | "success" | "error";
}

interface ToastContextValue {
  pushToast: (toast: ToastInput) => void;
}

export const TOAST_AUTO_DISMISS_MS = 5000;

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
