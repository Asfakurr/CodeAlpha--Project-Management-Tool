import { useCallback, useMemo, useState, type ReactNode } from "react";
import { TOAST_AUTO_DISMISS_MS, ToastContext, type ToastInput } from "./ToastContext";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastInput[]>([]);

  const pushToast = useCallback((toast: ToastInput) => {
    const id = toast.id ?? `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nextToast: ToastInput = { ...toast, id };
    setToasts((prev) => [...prev, nextToast]);
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_AUTO_DISMISS_MS);
    }
  }, []);

  const value = useMemo(() => ({ pushToast }), [pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            data-testid="toast"
            className="w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg"
          >
            <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
            {toast.message ? (
              <p className="mt-0.5 text-xs text-slate-600">{toast.message}</p>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
