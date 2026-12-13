import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuEye, LuInfo, LuX } from "react-icons/lu";
import { quoteAdmin } from "@/services/api/quotes";
import QuoteView from "@/components/Quote/QuoteView";
import { QuoteError, QuoteLoading } from "@/components/Quote/QuoteShell";
import { RdModeContext } from "@/redesign/shared";
import type { ClientQuote } from "@/types/quote";
import { leaveGhost } from "../../shell/leaveGhost";
import "@/redesign/redesign.css";
import "./clientPreview.css";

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
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Where the page was scrolled, for the closing copy.
  const scrollTop = useRef(0);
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

  // However it closes, fade it back out.
  useLayoutEffect(() => {
    const node = dialogRef.current;
    return () =>
      leaveGhost(node, {
        rootSelector: ".cp-root",
        scroll: { selector: ".cp-page", top: scrollTop.current },
        ms: 160,
      });
  }, []);

  const quote = state.kind === "ready" ? state.quote : null;
  const mode = theme === "light" ? "light" : "dark";

  // Portalled to <body>: the sidebar lives in the workspace's sticky
  // column, and `position: sticky` starts a new stacking context, so a z-index
  // set there only counted inside that column. The root sits above the
  // dashboard, its drawers and the chatbot, and under toasts (z-200), on a
  // solid page colour so nothing behind it shows through.
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="rd code cp-root"
      data-niche="code"
      data-mode={mode}
    >
      <header className="cp-bar">
        <span className="cp-chip" aria-hidden="true">
          <LuEye />
        </span>
        <div className="cp-text">
          <h2 id={titleId} className="cp-title">
            Client preview
          </h2>
          <p className="cp-sub" role="status">
            {quote ? (
              <>
                <span className="cp-num">{quote.quoteNumber}</span>
                <span aria-hidden="true"> · </span>
                What {quote.clientName || "your client"} sees at their link
              </>
            ) : state.kind === "error" ? (
              "The client page couldn't load."
            ) : (
              "Loading the client page…"
            )}
          </p>
          <p className="cp-sub cp-tag-m">Buttons are off. Nothing is sent.</p>
        </div>
        {/* Shown beside the title on wide screens, under it on phones; one copy is
            display:none at any width, so it's read once. */}
        <p className="cp-tag">Buttons are off. Nothing is sent.</p>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="rd-btn rd-btn-secondary cp-close"
        >
          <LuX aria-hidden="true" /> Close preview
        </button>
      </header>
      {unsaved && (
        <p className="cp-note">
          <LuInfo aria-hidden="true" />
          Showing the last saved version. Save to include your latest changes.
        </p>
      )}
      {/* The client page's own look (rd tokens), in the dashboard's theme. */}
      <div
        className="rd code pay qt qt-shell qt-preview cp-page"
        data-niche="code"
        data-mode={mode}
        data-leave-end
        onScroll={(e) => {
          scrollTop.current = e.currentTarget.scrollTop;
        }}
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
