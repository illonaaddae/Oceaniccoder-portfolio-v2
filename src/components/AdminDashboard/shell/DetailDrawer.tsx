import { useEffect, useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { LuX } from "react-icons/lu";
import "@/redesign/redesign.css";
import "./drawer.css";
import { leaveGhost } from "./leaveGhost";

interface Props {
  open: boolean;
  onClose: () => void;
  theme: "light" | "dark";
  /** The drawer's heading (an h2). */
  title: ReactNode;
  /** A line under the title: a date, a reference. */
  subtitle?: ReactNode;
  /** Shown before the title: an avatar or an icon. */
  lead?: ReactNode;
  /** Pinned to the bottom: the drawer's own actions. */
  footer?: ReactNode;
  /** Pinned under the header, above the scrolling body: tabs, a stepper. */
  bar?: ReactNode;
  /** "wide" for work done inside the drawer (a quote, a post), not just read. */
  size?: "default" | "wide";
  children: ReactNode;
}

/**
 * Where a drawer that just closed gave focus back, for a drawer opening in the
 * same commit (a pot's Add money closes the pot and opens the money drawer):
 * its own opener was taken away with the first drawer. Cleared next task.
 */
let handedBack: HTMLElement | null = null;

/**
 * The details of one record, in a panel that slides in from the right.
 *
 * Not a native <dialog>: showModal puts it in the top layer, and the
 * dashboard's confirm and the older modals (portals at z-100) opened from
 * inside it would sit underneath, unreachable. Instead it is a portal like
 * them: the rest of the page goes inert while it is open, Escape and the
 * backdrop close it, and focus goes back to whatever opened it.
 */
export function DetailDrawer({
  open,
  onClose,
  theme,
  title,
  subtitle,
  lead,
  footer,
  bar,
  size = "default",
  children,
}: Props) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Where the body was scrolled, for the closing copy (read after removal it's 0).
  const scrollTop = useRef(0);
  // What had focus as it opened, read before anything inside can take focus
  // (a form focusing its first field), so Close can give focus back to it.
  const openerRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) openerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  // However it closes, slide it back out.
  useLayoutEffect(() => {
    if (!open) return;
    const node = rootRef.current;
    scrollTop.current = 0;
    return () =>
      leaveGhost(node, {
        rootSelector: ".dd-root",
        scroll: { selector: ".dd-body", top: scrollTop.current },
      });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let opener = openerRef.current;
    // Opened as another drawer closed: that drawer has just given focus back
    // to what opened it, so that is where this one returns it too. A field in
    // here may already have taken that focus, so ask the closing drawer too.
    if (!opener || opener === document.body || !opener.isConnected) {
      const active = document.activeElement as HTMLElement | null;
      opener =
        active && active !== document.body && !panelRef.current?.contains(active)
          ? active
          : handedBack;
    }
    const background = Array.from(document.body.children).filter(
      (el) =>
        el !== rootRef.current &&
        !el.hasAttribute("inert") &&
        // Toasts stay live: a change made in here is announced.
        !el.hasAttribute("data-live-root"),
    );
    background.forEach((el) => el.setAttribute("inert", ""));
    document.documentElement.classList.add("drawer-open");
    // A form inside that took focus as it opened keeps it.
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();

    // Bubble phase: a confirm opened from inside the drawer catches Escape
    // first (capture) and stops it, so one press closes only the confirm.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      background.forEach((el) => el.removeAttribute("inert"));
      document.documentElement.classList.remove("drawer-open");
      // The page itself is no opener: a click that focused nothing (Safari) leaves it there.
      const back = opener && opener !== document.body && opener.isConnected ? opener : null;
      back?.focus();
      if (!back || document.activeElement !== back) document.getElementById("dash-main")?.focus();
      handedBack = back;
      setTimeout(() => {
        if (handedBack === back) handedBack = null;
      }, 0);
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div ref={rootRef} className="rd code dd-root" data-niche="code" data-mode={theme}>
      {/* The backdrop is a mouse convenience; Escape and Close do the same. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events */}
      <div className="dd-scrim" onClick={() => closeRef.current()} />
      <div
        ref={panelRef}
        className="dd-panel"
        data-size={size === "wide" ? "wide" : undefined}
        data-leave-end
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="dd-head">
          {lead}
          <div className="dd-head-text">
            <h2 id={titleId} className="dd-title">
              {title}
            </h2>
            {subtitle && <p className="dd-sub">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="dd-x"
            aria-label="Close"
            onClick={() => closeRef.current()}
          >
            <LuX aria-hidden="true" />
          </button>
        </header>
        {bar && <div className="dd-bar">{bar}</div>}
        <div
          className="dd-body"
          onScroll={(e) => {
            scrollTop.current = e.currentTarget.scrollTop;
          }}
        >
          {children}
        </div>
        {footer && <footer className="dd-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** A titled block inside the drawer, with an icon. */
export function DrawerSection({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ "aria-hidden"?: boolean | "true" }>;
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="dd-sec" aria-labelledby={id}>
      <h3 id={id} className="dd-sec-title">
        <Icon aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}
