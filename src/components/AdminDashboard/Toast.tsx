import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LuCircleAlert, LuCircleCheck, LuInfo, LuX } from "react-icons/lu";
export type { ToastType, ToastMessage } from "./useToastHook";
export { useToast } from "./useToastHook";
import type { ToastMessage } from "./useToastHook";
import "@/redesign/redesign.css";
import "./toast.css";

interface ToastProps {
  toasts: ToastMessage[];
  onRemove: (id: string) => void;
  theme: "light" | "dark";
}

const ICON = { success: LuCircleCheck, error: LuCircleAlert, info: LuInfo } as const;
const SHOWN_MS = 5000;

const ToastItem: React.FC<{ toast: ToastMessage; onRemove: (id: string) => void }> = ({
  toast,
  onRemove,
}) => {
  // Errors stay until dismissed: a keyboard user inside a drawer can't reach
  // the toast to hold it (WCAG 2.2.1). Others go after 5s, paused while the
  // pointer or focus is on them, with a fresh 5s once it leaves.
  const sticky = toast.type === "error";
  const timer = useRef<number | undefined>(undefined);
  const start = () => {
    if (sticky) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onRemove(toast.id), SHOWN_MS);
  };
  const pause = () => window.clearTimeout(timer.current);

  useEffect(() => {
    start();
    return pause;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per toast
  }, [toast.id]);

  const Icon = ICON[toast.type];
  return (
    <div
      className="tt"
      data-type={toast.type}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) start();
      }}
    >
      <Icon className="tt-icon" aria-hidden="true" />
      <p className="tt-text">{toast.message}</p>
      <button
        type="button"
        className="tt-x"
        aria-label="Dismiss notification"
        onClick={() => onRemove(toast.id)}
      >
        <LuX aria-hidden="true" />
      </button>
    </div>
  );
};

/**
 * The dashboard's toasts. A body child of its own, always there, and marked
 * data-live-root so a drawer or confirm doesn't make it inert. The words are
 * announced from a text-only status region, so the Dismiss button isn't read
 * out with every message.
 */
export const ToastContainer: React.FC<ToastProps> = ({ toasts, onRemove, theme }) =>
  createPortal(
    <div className="rd code tt-root" data-niche="code" data-mode={theme} data-live-root="">
      <div className="sr-only" role="status">
        {toasts.map((t) => (
          <p key={t.id}>{t.message}</p>
        ))}
      </div>
      <div className="tt-stack">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onRemove={onRemove} />
        ))}
      </div>
    </div>,
    document.body,
  );
