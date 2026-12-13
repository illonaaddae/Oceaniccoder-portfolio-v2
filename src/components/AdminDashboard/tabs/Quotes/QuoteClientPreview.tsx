import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaTimes } from "react-icons/fa";
import { quoteAdmin } from "@/services/api/quotes";
import QuoteView from "@/components/Quote/QuoteView";
import { QuoteError, QuoteLoading } from "@/components/Quote/QuoteShell";
import { RdModeContext } from "@/redesign/shared";
import type { ClientQuote } from "@/types/quote";

/** Focusable and on screen: not inside a closed <details> (its own summary aside). */
function reachable(el: HTMLElement) {
  if (el.closest("[hidden], [inert]")) return false;
  for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) {
    const ownSummary = el.tagName === "SUMMARY" && el.parentElement === d;
    if (!d.open && !ownSummary) return false;
  }
  return true;
}

/** Stands in for the accept/decline form, which can't be used from a preview. */
function DecisionPlaceholder() {
  return (
    <section className="qt-decide" id="decision" aria-labelledby="decision-title">
      <h2 id="decision-title" className="qt-decide-title">
        Your decision
      </h2>
      <p className="qt-small">
        Your client accepts or declines the quote here. This is turned off in the preview.
      </p>
    </section>
  );
}

/**
 * Full-screen "Preview as client": the client quote page built from the
 * server's client view of the saved quote, for any status. Read-only: no
 * accept/decline form, and the payment buttons can't be clicked.
 */
export default function QuoteClientPreview({
  id,
  theme,
  unsaved = false,
  onClose,
}: {
  id: string;
  theme: string;
  /** The editor has changes that aren't saved, so they won't show here. */
  unsaved?: boolean;
  onClose: () => void;
}) {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; quote: ClientQuote }
  >({ kind: "loading" });
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Kept in a ref so a new onClose from the parent doesn't re-run the
  // focus and scroll-lock effect below.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const { quote } = await quoteAdmin<{ quote: ClientQuote }>("clientView", { id });
      setState({ kind: "ready", quote });
    } catch (e) {
      setState({
        kind: "error",
        message: e instanceof Error ? e.message : "Couldn't load the preview.",
      });
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      // Keep Tab inside the preview so focus can't land on the editor behind it.
      // Focus is moved by hand on every Tab: browsers and test DOMs disagree on
      // whether <summary> is tabbable, so "is this the last one" can't be trusted.
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter(reachable);
      if (focusable.length === 0) return;
      e.preventDefault();
      const at = focusable.indexOf(document.activeElement as HTMLElement);
      const step = e.shiftKey ? -1 : 1;
      const next =
        at === -1
          ? e.shiftKey
            ? focusable.length - 1
            : 0
          : (at + step + focusable.length) % focusable.length;
      focusable[next].focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const quote = state.kind === "ready" ? state.quote : null;
  const mode = theme === "light" ? "light" : "dark";

  // Portalled to <body>: the sidebar lives in the workspace's sticky
  // column, and `position: sticky` starts a new stacking context, so a z-index
  // set here only counted inside that column. The admin sidebar and the
  // editor's action bar painted over the preview. z-[180] sits above the
  // sidebar and chatbot (z-60 and below) and under toasts (z-200). The solid
  // background matters: the banner's tint is see-through, and without it the
  // dashboard header showed through behind the banner text.
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Client preview"
      data-theme={theme === "light" ? "light" : "dark"}
      className="fixed inset-0 z-[180] flex flex-col"
      style={{ background: "var(--bg-primary)" }}
    >
      <div
        className="shrink-0 flex flex-wrap items-center gap-3 px-4 py-3 border-b"
        style={{
          background: "var(--status-pending-bg)",
          color: "var(--status-pending-text)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <p role="status" className="flex-1 min-w-[12rem] text-sm font-semibold">
          Preview — this is what your client sees. Nothing is sent.
          {unsaved && (
            <span className="block font-normal">
              Showing the last saved version. Save to include your latest changes.
            </span>
          )}
        </p>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold"
          style={{ borderColor: "currentColor", color: "inherit" }}
        >
          <FaTimes aria-hidden /> Close preview
        </button>
      </div>
      {/* The client page's own look (rd tokens), in the dashboard's theme. */}
      <div
        className="rd code pay qt qt-shell qt-preview min-h-0 flex-1 overflow-y-auto overscroll-contain"
        data-niche="code"
        data-mode={mode}
      >
        <RdModeContext.Provider value={mode}>
          <div className="wrap pay-page qt-shell-main">
            {state.kind === "loading" && <QuoteLoading />}
            {state.kind === "error" && (
              <QuoteError message={state.message} onRetry={load} headingLevel={2} />
            )}
            {quote && (
              <QuoteView
                quote={quote}
                token=""
                admin
                preview
                decision={
                  quote.status === "draft" || quote.status === "sent" ? (
                    <DecisionPlaceholder />
                  ) : null
                }
              />
            )}
          </div>
        </RdModeContext.Provider>
      </div>
    </div>,
    document.body,
  );
}
