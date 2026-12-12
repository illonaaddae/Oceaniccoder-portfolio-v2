import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";
import "./flip.css";

export interface FlipPage {
  label: string;
  content: ReactNode;
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The phone home as a book: one screen per page, turned by swiping sideways
 * or with the buttons. It is the browser's own sideways scroll with snap
 * points, so swipe, keyboard focus and screen readers work as on any page;
 * the page turn is a scroll-linked animation in flip.css, and with reduced
 * motion (or a browser without scroll-linked animations) pages just slide.
 */
export default function FlipBook({ pages }: { pages: FlipPage[] }) {
  const root = useRef<HTMLDivElement>(null);
  const book = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  // The book fills the screen under the sticky header.
  useLayoutEffect(() => {
    const head = document.querySelector<HTMLElement>(".c-head");
    if (head) root.current?.style.setProperty("--fl-head", `${head.offsetHeight}px`);
  }, []);

  useEffect(() => {
    const el = book.current;
    if (!el) return;
    const onScroll = () => setAt(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const go = (i: number) => {
    const el = book.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduceMotion() ? "auto" : "smooth" });
  };

  const last = pages.length - 1;
  return (
    <div className="fl" ref={root}>
      <div className="fl-book" ref={book}>
        {pages.map((p, i) => (
          <div
            key={p.label}
            className="fl-page"
            role="group"
            aria-label={`Page ${i + 1} of ${pages.length}: ${p.label}`}
            style={{ zIndex: pages.length - i }}
          >
            <div className="fl-leaf">{p.content}</div>
          </div>
        ))}
      </div>

      <div className="fl-bar">
        <button
          type="button"
          className="rd-btn rd-btn-secondary fl-btn"
          onClick={() => go(at - 1)}
          disabled={at === 0}
          aria-label="Previous page"
        >
          <LuArrowLeft aria-hidden="true" />
        </button>
        <p className="fl-where" aria-live="polite">
          <span className="mono">
            {at + 1} / {pages.length}
          </span>{" "}
          {pages[at]?.label}
        </p>
        <button
          type="button"
          className="rd-btn rd-btn-secondary fl-btn fl-next"
          onClick={() => go(at + 1)}
          disabled={at === last}
          aria-label={at < last ? `Next page: ${pages[at + 1].label}` : "Next page"}
        >
          Next
          <LuArrowRight aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
