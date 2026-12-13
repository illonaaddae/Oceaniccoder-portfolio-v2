/* global HTMLSpanElement */
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../shared";

/**
 * The opening for "code becomes page", on the timing agreed in the plan:
 *
 *    0 ms  GET /, with a thin progress line
 *  250 ms  the hero's markup streams in, line by line
 * 1000 ms  the <h1>Illona Addae</h1> line morphs into the real heading
 * 1700 ms  layout boxes appear, labelled with their real sizes
 * 2250 ms  the boxes clear and the portrait paints in (blur to sharp)
 * 2950 ms  "DOM ready in N ms", measured in this browser
 * 3350 ms  the main button pulses once
 *
 * Plays once per visit. Any key, click or tap skips to the end. With reduced
 * motion on, the finished page shows at once. The real page is in the DOM the
 * whole time, so screen readers never wait for it.
 */

export type Phase = "source" | "morph" | "boxes" | "paint" | "ready" | "done";

const PLAYED_KEY = "oc-rd-opening-played";
const AT: Array<[number, Phase]> = [
  [1000, "morph"],
  [1700, "boxes"],
  [2250, "paint"],
  [2950, "ready"],
  [3350, "done"],
];

export function useOpening() {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>(() => {
    if (typeof window === "undefined") return "done";
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "done";
    // ?replay plays it again, for reviewing the sequence.
    const replay = new URLSearchParams(window.location.search).has("replay");
    if (!replay && sessionStorage.getItem(PLAYED_KEY)) return "done";
    return "source";
  });
  const timers = useRef<number[]>([]);

  const skip = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPhase("done");
  }, []);

  useEffect(() => {
    if (phase !== "source") return;
    sessionStorage.setItem(PLAYED_KEY, "1");
    timers.current = AT.map(([ms, p]) => window.setTimeout(() => setPhase(p), ms));
    const onInput = () => skip();
    window.addEventListener("keydown", onInput, { once: true });
    window.addEventListener("pointerdown", onInput, { once: true });
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", onInput);
      window.removeEventListener("pointerdown", onInput);
    };
    // Runs once, when the sequence starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (reduced) skip();
  }, [reduced, skip]);

  return { phase, skip };
}

/** Label each [data-box] element in the hero with its real rendered size. */
export function useBoxSizes(root: React.RefObject<HTMLElement | null>, phase: Phase) {
  useEffect(() => {
    if (phase !== "boxes" || !root.current) return;
    root.current.querySelectorAll<HTMLElement>("[data-box]").forEach((el) => {
      const r = el.getBoundingClientRect();
      el.dataset.size = `${Math.round(r.width)} × ${Math.round(r.height)}`;
    });
  }, [phase, root]);
}

const SOURCE: Array<{ text: string; indent?: number; h1?: boolean }> = [
  { text: "<!doctype html>" },
  { text: '<html lang="en">' },
  { text: "<main>", indent: 1 },
  { text: '<section class="hero">', indent: 2 },
  { text: '<p class="readout">GET / 200</p>', indent: 3 },
  { text: "<h1>Illona Addae</h1>", indent: 3, h1: true },
  { text: '<p class="lede">Software engineer at AmaliTech.</p>', indent: 3 },
  { text: '<a href="/book">Book a call</a>', indent: 3 },
  { text: '<img class="portrait" src="headshot.webp">', indent: 3 },
  { text: "</section>", indent: 2 },
];
const LINE_MS = 70;

/** The overlay: request line, progress, and the markup that becomes the page. */
export function OpeningOverlay({ phase, onSkip }: { phase: Phase; onSkip: () => void }) {
  const [lines, setLines] = useState(0);
  const nameRef = useRef<HTMLSpanElement>(null);
  const [gone, setGone] = useState(false);

  // Stream the markup in from 250 ms.
  useEffect(() => {
    if (phase !== "source") return;
    const timers = SOURCE.map((_, i) =>
      window.setTimeout(() => setLines(i + 1), 250 + i * LINE_MS),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase]);

  // 1000 ms: fly the h1 line onto the real heading, then fade it into it.
  useEffect(() => {
    if (phase !== "morph") return;
    const from = nameRef.current;
    const to = document.getElementById("c-name");
    if (!from || !to) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    // Grow from the code's font size to the heading's.
    const scale =
      parseFloat(window.getComputedStyle(to).fontSize) /
      parseFloat(window.getComputedStyle(from).fontSize);
    const dx = b.left - a.left;
    const dy = b.top - a.top;
    const ease = "cubic-bezier(0.2, 0, 0, 1)";
    from.animate(
      [
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 1, offset: 0.7 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
      ],
      { duration: 650, easing: ease, fill: "forwards" },
    );
    to.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], {
      duration: 650,
      easing: ease,
      fill: "backwards",
    });
  }, [phase]);

  useEffect(() => {
    if (phase === "boxes" || phase === "paint" || phase === "ready" || phase === "done") {
      setGone(true);
    }
  }, [phase]);

  if (gone) return null;

  return (
    <div className={`op-overlay${phase === "morph" ? " is-leaving" : ""}`} aria-hidden="true">
      <div className="op-progress">
        <i />
      </div>
      <div className="wrap op-inner">
        <p className="op-request mono">
          <span>GET /</span> <span className="op-ok">200</span>{" "}
          <span className="muted">oceaniccoder.dev</span>
        </p>
        <pre className="op-source mono">
          {SOURCE.slice(0, lines).map((l) => (
            <span key={l.text} className={`op-line${l.h1 ? " op-h1" : ""}`}>
              {"  ".repeat(l.indent ?? 0)}
              {l.h1 ? (
                <>
                  <span className="op-tag">{"<h1>"}</span>
                  <span ref={nameRef} className="op-name">
                    Illona Addae
                  </span>
                  <span className="op-tag">{"</h1>"}</span>
                </>
              ) : (
                l.text
              )}
              {"\n"}
            </span>
          ))}
          <span className="op-caret" />
        </pre>
      </div>
      <button type="button" className="op-skip mono" onClick={onSkip} tabIndex={-1}>
        Press any key or tap to skip
      </button>
    </div>
  );
}
