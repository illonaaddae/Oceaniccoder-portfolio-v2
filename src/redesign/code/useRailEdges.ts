import { useEffect, type RefObject } from "react";

/**
 * Marks which ends of a sideways-scrolling rail have more to see, as
 * data-edges on the element: "start", "end", "both" or "none". The CSS fades
 * only those edges, so the fade goes away once the rail is scrolled to its end.
 * Pass `contentKey` when the items change, so the rail is measured again.
 */
export function useRailEdges(ref: RefObject<HTMLElement | null>, contentKey?: unknown) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft < max - 1;
      el.dataset.edges = start && end ? "both" : start ? "start" : end ? "end" : "none";
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resize?.disconnect();
    };
  }, [ref, contentKey]);
}
