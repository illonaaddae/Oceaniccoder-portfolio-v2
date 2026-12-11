import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

/** How many are shown after one more press, never past the total. */
export function nextShown(shown: number, total: number, step: number): number {
  return Math.min(total, shown + step);
}

/** A hand-typed address can't ask for an endless list. */
const MAX_STEPS = 100;

/**
 * The count kept in the address (?client=12), rounded up to a whole step.
 * Anything missing or odd falls back to one step.
 */
export function parseShown(raw: string | null, step: number): number {
  if (!raw || !/^\d+$/.test(raw)) return step;
  const steps = Math.ceil(Number(raw) / step);
  return Math.min(MAX_STEPS, Math.max(1, steps)) * step;
}

/**
 * A list that grows by `step` with each "Show more". With `param`, the count
 * lives in the address (replaced, not pushed), so Back from a case study lands
 * on the same list with the same projects showing.
 */
export function useShowMore<T>(items: T[], step: number, param?: string) {
  const [params, setParams] = useSearchParams();
  const [localShown, setLocalShown] = useState(step);
  const shown = param ? parseShown(params.get(param), step) : localShown;
  // Index of the first item a press adds: focus moves there so keyboard and
  // screen reader users carry on from the new items, not from the button.
  const firstNew = useRef<number | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  const more = () => {
    const next = nextShown(shown, items.length, step);
    firstNew.current = Math.min(shown, items.length);
    if (param) {
      setParams(
        (p) => {
          p.set(param, String(next));
          return p;
        },
        { replace: true, preventScrollReset: true },
      );
    } else {
      setLocalShown(next);
    }
    setFocusTick((t) => t + 1);
  };

  return {
    visible: items.slice(0, shown),
    total: items.length,
    hasMore: shown < items.length,
    more,
    focusIndex: firstNew.current,
    focusTick,
  };
}

/**
 * After each press (not on first render), calls `focus` until it finds the
 * first new item. The address update lands a render after the press, so the
 * item may not be on screen the first time this runs: `shown` re-runs it.
 */
export function useFocusNew(tick: number, shown: number, focus: () => boolean) {
  const seen = useRef(tick);
  useEffect(() => {
    if (seen.current === tick) return;
    if (focus()) seen.current = tick;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, shown]);
}

export function ShowMoreButton({
  shown,
  total,
  noun,
  onMore,
}: {
  shown: number;
  total: number;
  noun: string;
  onMore: () => void;
}) {
  const hasMore = shown < total;
  return (
    <div className="show-more" data-done={hasMore ? undefined : true}>
      {hasMore && (
        <button type="button" className="rd-btn rd-btn-secondary" onClick={onMore}>
          Show more {noun}
        </button>
      )}
      {/* Visible while there's more; once all are out it stays for screen readers only. */}
      <p className={hasMore ? "show-more-count" : "sr-only"} role="status">
        Showing {shown} of {total}
      </p>
    </div>
  );
}
