/**
 * Plays an overlay's closing animation after React has removed it.
 *
 * Drawers and the client preview are unmounted the moment they close (Escape,
 * the backdrop, a save that swaps in the next drawer), so their own exit can't
 * run. This leaves a copy behind for the length of the exit: hidden from
 * assistive tech, inert and click-through, then removed. Its CSS plays the
 * animation off the `is-leaving` class.
 *
 * When another overlay of the same kind opens in the same moment (one drawer
 * swapped for the next), the copy stays still underneath it instead of sliding
 * away, so the page doesn't flash between the two.
 */
export function leaveGhost(
  node: HTMLElement | null,
  {
    rootSelector,
    scroll,
    ms = 200,
    underMs = 320,
  }: {
    /** Matches a live overlay of the same kind, to spot a swap. */
    rootSelector: string;
    /** The element that scrolls, and where it was, so the copy doesn't jump to the top. */
    scroll?: { selector: string; top: number };
    /** The exit's length, plus a little, before the copy is removed. */
    ms?: number;
    /** How long the still copy waits under the next overlay as it slides in. */
    underMs?: number;
  },
) {
  // jsdom (tests) has no matchMedia and plays no animations: skip the copy, so
  // no duplicate text lingers after a close.
  if (!node || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  // Reduced motion: no exit at all, so no copy lingers either.
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  ghost.querySelectorAll("[role=dialog]").forEach((el) => el.removeAttribute("role"));
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.classList.add("is-leaving");
  document.body.appendChild(ghost);
  if (scroll) {
    const scroller = ghost.querySelector<HTMLElement>(scroll.selector);
    if (scroller) scroller.scrollTop = scroll.top;
  }

  let done = false;
  const remove = () => {
    if (done) return;
    done = true;
    ghost.remove();
  };
  // The next overlay mounts in the same commit; look once it's in the page.
  requestAnimationFrame(() => {
    const swapped = Array.from(document.querySelectorAll(rootSelector)).some(
      (el) => el !== ghost && !el.classList.contains("is-leaving"),
    );
    if (swapped) {
      ghost.classList.add("is-under");
      window.setTimeout(remove, underMs);
      return;
    }
    window.setTimeout(remove, ms + 80);
  });
  ghost.addEventListener("animationend", (e) => {
    if (e.target === ghost.querySelector("[data-leave-end]")) remove();
  });
}
