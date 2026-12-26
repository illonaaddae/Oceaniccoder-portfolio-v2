// Asks before a tab with unsaved work is left inside the dashboard. One tab at
// a time registers a guard while it has unsaved changes; switching tabs
// through setTab (useTabParam) or through any same-site link asks it first.
// Leaving the site is the tab's own beforeunload's job.
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

type Ask = () => Promise<boolean>;
let guard: Ask | null = null;

/** Whether the dashboard may leave the open tab: asks the guard when there is one. */
export function mayLeave(): Promise<boolean> {
  return guard ? guard() : Promise.resolve(true);
}

/** Whether a tab has unsaved work to ask about. */
export function hasLeaveGuard(): boolean {
  return guard !== null;
}

/** Test helper: drop any guard. */
export function clearLeaveGuard() {
  guard = null;
}

/** A same-site link click that would leave this page or tab, as the address to go to. */
function leavingTo(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return null;
  }
  const a = (e.target as Element | null)?.closest?.("a[href]");
  if (
    !(a instanceof window.HTMLAnchorElement) ||
    (a.target && a.target !== "_self") ||
    a.download
  ) {
    return null;
  }
  const url = new URL(a.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const here = new URL(window.location.href);
  if (url.pathname === here.pathname && url.search === here.search) return null;
  return url.pathname + url.search + url.hash;
}

/**
 * While `active`, asks with `ask` (true leaves) before the dashboard switches
 * away: links are held until she answers, and setTab waits on mayLeave.
 */
export function useLeaveGuard(active: boolean, ask: Ask) {
  const navigate = useNavigate();
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => {
    if (!active) return;
    let asking = false;
    const own: Ask = async () => {
      if (asking) return false;
      asking = true;
      try {
        return await askRef.current();
      } finally {
        asking = false;
      }
    };
    guard = own;
    // Capture on the document runs before the router's own link handling.
    const onClick = (e: MouseEvent) => {
      const to = leavingTo(e);
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      void own().then((ok) => {
        if (ok) {
          if (guard === own) guard = null;
          navigate(to);
        }
      });
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (guard === own) guard = null;
    };
  }, [active, navigate]);
}
