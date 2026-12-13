import { useEffect, useRef, useState } from "react";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";

/*
 * A list shown a page at a time: Previous · Page 2 of 4 · Next under it.
 * Kind words, Certificates and the Writing index use it. On a page change
 * the new items fade in one after another (pager.css), the page glides back
 * to the list's top if you'd scrolled past it, and focus goes to the first
 * new item so keyboard and screen reader users carry on from there.
 */

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Room left above the list for the sticky header when it glides into view. */
const HEAD_ROOM = 96;

/**
 * After a page change: focus the page's first item, and glide back to the
 * list's top if it's scrolled out of view above.
 */
export function revealPage(list: HTMLElement, itemSelector: string) {
  list.querySelector<HTMLElement>(itemSelector)?.focus({ preventScroll: true });
  const top = list.getBoundingClientRect().top;
  if (top < HEAD_ROOM) {
    window.scrollTo({
      top: window.scrollY + top - HEAD_ROOM,
      behavior: reducedMotion() ? "instant" : "smooth",
    });
  }
}

export function usePager<T>(items: T[], perPage: number, itemSelector: string) {
  const [page, setPage] = useState(0);
  // Set by the first page change: from then on the list animates in.
  const [paged, setPaged] = useState(false);
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(page, pages - 1);
  const start = current * perPage;
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (box.current) revealPage(box.current, itemSelector);
  }, [current, itemSelector]);

  return {
    visible: items.slice(start, start + perPage),
    start,
    current,
    pages,
    box,
    /** Spread on the list (with key={current}) so a new page fades in. */
    listProps: { "data-paged": paged || undefined },
    go(to: number) {
      if (to < 0 || to >= pages || to === current) return;
      moved.current = true;
      setPaged(true);
      setPage(to);
    },
  };
}

export function Pager({
  label,
  current,
  pages,
  go,
}: {
  label: string;
  current: number;
  pages: number;
  go: (to: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <nav className="pager" aria-label={label}>
      <button
        type="button"
        className="rd-btn rd-btn-secondary"
        onClick={() => go(current - 1)}
        disabled={current === 0}
      >
        <LuArrowLeft aria-hidden="true" /> Previous
      </button>
      <p className="pager-at mono" role="status">
        Page {current + 1} of {pages}
      </p>
      <button
        type="button"
        className="rd-btn rd-btn-secondary"
        onClick={() => go(current + 1)}
        disabled={current === pages - 1}
      >
        Next <LuArrowRight aria-hidden="true" />
      </button>
    </nav>
  );
}
