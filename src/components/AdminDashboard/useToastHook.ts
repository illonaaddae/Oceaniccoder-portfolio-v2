import { useCallback, useMemo, useState } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

let nextId = 0;

export const useToast = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Stable, so a toast's own timer isn't restarted by every render.
  const addToast = useCallback((type: ToastType, message: string) => {
    const id = `t${++nextId}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const actions = useMemo(
    () => ({
      success: (m: string) => addToast("success", m),
      error: (m: string) => addToast("error", m),
      info: (m: string) => addToast("info", m),
    }),
    [addToast],
  );

  return { toasts, removeToast, ...actions };
};
