// The Links tab's small controls: a visible switch, a character counter, and
// the Up/Down pair for reordering. Styles in links.css.
import { LuArrowDown, LuArrowUp } from "react-icons/lu";

/** An on/off switch. `label` is its accessible name; `text` is shown beside it. */
export function Switch({
  label,
  checked,
  onChange,
  text,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  text?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={text === label ? undefined : label}
      className="lt-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="lt-switch-track" aria-hidden="true" />
      {text && <span className="lt-switch-text">{text}</span>}
    </button>
  );
}

/** "12/80" beside a capped field; referenced by its aria-describedby. */
export function Counter({ id, n, max }: { id: string; n: number; max: number }) {
  return (
    <span id={id} className="lt-count" data-full={n >= max || undefined}>
      {n}/{max}
      <span className="sr-only"> characters</span>
    </span>
  );
}

/**
 * Up and Down for one entry. aria-disabled at either end, so the button that
 * was just used keeps focus when its entry reaches the top or the bottom.
 */
export function MoveButtons({
  name,
  moveKey,
  first,
  last,
  onMove,
}: {
  name: string;
  /** Marks the buttons so focus can find them again after the list re-renders. */
  moveKey: string;
  first: boolean;
  last: boolean;
  onMove: (dir: -1 | 1) => void;
}) {
  return (
    <span className="lt-move">
      <button
        type="button"
        className="lt-icon-btn"
        aria-label={`Move ${name} up`}
        aria-disabled={first || undefined}
        data-move={`${moveKey}:up`}
        onClick={() => {
          if (!first) onMove(-1);
        }}
      >
        <LuArrowUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className="lt-icon-btn"
        aria-label={`Move ${name} down`}
        aria-disabled={last || undefined}
        data-move={`${moveKey}:down`}
        onClick={() => {
          if (!last) onMove(1);
        }}
      >
        <LuArrowDown aria-hidden="true" />
      </button>
    </span>
  );
}

/** Puts focus back on a move button once the list has re-rendered in its new order. */
export function refocusMove(moveKey: string, dir: -1 | 1) {
  const key = moveKey.replace(/["\\]/g, "\\$&");
  const selector = `[data-move="${key}:${dir < 0 ? "up" : "down"}"]`;
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
}
