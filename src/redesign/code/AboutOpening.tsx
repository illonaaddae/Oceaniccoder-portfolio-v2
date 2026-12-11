import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "../shared";

/**
 * About opening, after Wabi's "Many Years Ago," (her-picks 7), played like a
 * loader: a few short lines take turns in the same spot, then the overlay
 * clears and the page is already there, starting at "Illona Addae." No
 * scrolling through it.
 *
 * Plays once per visit (?replay plays it again). Any key, click, tap or wheel
 * skips it. With reduced motion on it never plays. The real page is in the DOM
 * the whole time but inert while the cover is up, so nothing can be focused
 * under it; the lines repeat facts the page states anyway, so the overlay is
 * hidden from screen readers.
 *
 * DRAFT LINES for Illona to rewrite. Facts only, from the dashboard
 * (Education, Career Journey). No backstory, and nothing about client work.
 */
const LINES = [
  "January 2023.",
  "Computer Science at Accra Technical University.",
  "First Class Honours.",
  "SLINT Tech, founded in 2025.",
  "Software engineer at AmaliTech.",
];
const LINE_MS = 900;
const LEAVE_MS = 450;
const TOTAL_MS = LINES.length * LINE_MS;

const PLAYED_KEY = "oc-rd-about-opening-played";
const SKIP_EVENTS = ["keydown", "pointerdown", "wheel", "touchmove"] as const;

/** Storage can throw when the browser blocks it; treat that as "already played". */
function shouldPlay() {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  if (new URLSearchParams(window.location.search).has("replay")) return true;
  try {
    return !window.sessionStorage.getItem(PLAYED_KEY);
  } catch {
    return false;
  }
}

function markPlayed() {
  try {
    window.sessionStorage.setItem(PLAYED_KEY, "1");
  } catch {
    // Storage blocked: it may play again next visit, which is harmless.
  }
}

/** Make everything outside `el` inert; returns the undo. */
function inertOutside(el: HTMLElement) {
  const changed: HTMLElement[] = [];
  let node: HTMLElement = el;
  while (node.parentElement && node !== document.body) {
    for (const sib of Array.from(node.parentElement.children)) {
      if (sib !== node && sib instanceof HTMLElement && !sib.inert) {
        sib.inert = true;
        changed.push(sib);
      }
    }
    node = node.parentElement;
  }
  return () => changed.forEach((s) => (s.inert = false));
}

export default function AboutOpening() {
  const reduced = useReducedMotion();
  // Decided on the first render, so the page never flashes before the overlay.
  const [state, setState] = useState<"playing" | "leaving" | "done">(() =>
    shouldPlay() ? "playing" : "done",
  );
  const [line, setLine] = useState(0);
  const coverRef = useRef<HTMLDivElement>(null);
  const playing = state === "playing";

  const skip = useCallback(() => {
    setState((s) => (s === "playing" ? "leaving" : s));
  }, []);

  // While playing: step the lines, listen for a skip, hold the page still.
  useEffect(() => {
    if (!playing) return;
    markPlayed();
    const timers = LINES.slice(1).map((_, i) =>
      window.setTimeout(() => setLine(i + 1), (i + 1) * LINE_MS),
    );
    timers.push(window.setTimeout(skip, TOTAL_MS));
    const onInput = (e: Event) => {
      // Modifier keys and browser shortcuts are not a request to skip.
      if (e instanceof KeyboardEvent) {
        if (e.metaKey || e.ctrlKey || ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
        if (e.key === "Tab") e.preventDefault();
      }
      skip();
    };
    SKIP_EVENTS.forEach((ev) => window.addEventListener(ev, onInput));
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      SKIP_EVENTS.forEach((ev) => window.removeEventListener(ev, onInput));
      html.style.overflow = prevOverflow;
    };
  }, [playing, skip]);

  // Fade out, then unmount the cover.
  useEffect(() => {
    if (state !== "leaving") return;
    const t = window.setTimeout(() => setState("done"), LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [state]);

  // The page under the cover can't be focused or read until it clears.
  useLayoutEffect(() => {
    if (state === "done" || !coverRef.current) return;
    return inertOutside(coverRef.current);
  }, [state]);

  useEffect(() => {
    if (reduced) skip();
  }, [reduced, skip]);

  if (state === "done") return null;

  return (
    <div
      ref={coverRef}
      className="ao"
      data-leaving={state === "leaving" || undefined}
      aria-hidden="true"
    >
      <div className="ao-progress">
        <i style={{ animationDuration: `${TOTAL_MS}ms` }} />
      </div>
      <div className="wrap ao-stage">
        {/* key restarts the enter animation for each line */}
        <p key={line} className="ao-line">
          {LINES[line]}
        </p>
      </div>
      <p className="ao-skip mono">Press any key or tap to skip</p>
    </div>
  );
}
