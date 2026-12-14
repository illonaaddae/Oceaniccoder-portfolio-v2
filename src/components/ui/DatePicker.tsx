import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuCalendar, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import "@/redesign/redesign.css";
import "./datePicker.css";

interface DatePickerProps {
  /** ISO date string "YYYY-MM-DD" or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  theme: "light" | "dark";
  placeholder?: string;
  ariaLabel?: string;
  /** Id of a visible label; the trigger is then named by it plus the shown date. */
  labelId?: string;
  /** Id of a hint shown with the field; the trigger is then described by it. */
  describedBy?: string;
  /** "sm" matches CustomSelect's compact size (14px text). */
  size?: "md" | "sm";
  className?: string;
  /** Earliest selectable date, ISO "YYYY-MM-DD". Mirrors `<input type="date" min>`. */
  min?: string;
  /** Latest selectable date, ISO "YYYY-MM-DD". Mirrors `<input type="date" max>`. */
  max?: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PANEL_W = 336; // seven 44px days plus padding
const PANEL_H = 430; // approx, for flip calc

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** The ISO day `n` days after `iso`, computed on the local calendar (no time-zone drift). */
const shiftDays = (iso: string, n: number) => {
  const p = parseISO(iso);
  if (!p) return iso;
  const d = new Date(p.y, p.m, p.d + n);
  return toISO(d.getFullYear(), d.getMonth(), d.getDate());
};

/** Same day `n` months on, clamped to the target month's length (31 Jan + 1 → 28/29 Feb). */
const shiftMonths = (iso: string, n: number) => {
  const p = parseISO(iso);
  if (!p) return iso;
  const first = new Date(p.y, p.m + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return toISO(first.getFullYear(), first.getMonth(), Math.min(p.d, last));
};

// Parse "YYYY-MM-DD" into parts without timezone drift.
const parseISO = (s: string): { y: number; m: number; d: number } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) };
};

/**
 * Design-system date picker — a themed replacement for `<input type="date">`,
 * whose calendar popup is an unstyled OS surface. Emits/consumes an ISO
 * "YYYY-MM-DD" string so it's a drop-in for the native date input's value.
 *
 * The calendar renders in a portal with fixed positioning that clamps/flips to
 * stay on-screen, so it is never clipped by a scrolling/overflow container
 * (e.g. a modal body) and works on small screens.
 */
export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  theme,
  placeholder = "Select date",
  ariaLabel,
  labelId,
  describedBy,
  size = "md",
  className = "",
  min,
  max,
}) => {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const parsed = useMemo(() => parseISO(value), [value]);
  const today = new Date();

  const [view, setView] = useState(() =>
    parsed ? { y: parsed.y, m: parsed.m } : { y: today.getFullYear(), m: today.getMonth() },
  );
  // The day that holds the calendar's single tab stop (roving tabindex).
  const [focusDay, setFocusDay] = useState("");

  const inRange = (iso: string) => !(min && iso < min) && !(max && iso > max);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const reposition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(PANEL_W, window.innerWidth - 16);
    let left = r.left;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - 8 - width;
    if (left < 8) left = 8;
    let top = r.bottom + 6;
    // Flip above the trigger if it would overflow the bottom and there's room.
    if (top + PANEL_H > window.innerHeight - 8 && r.top - PANEL_H - 6 > 8) {
      top = r.top - PANEL_H - 6;
    }
    setCoords({ top, left, width });
  }, []);

  useEffect(() => {
    if (!open) {
      // Forget the old position so the focus effect waits for this open's placement.
      setCoords(null);
      return;
    }
    const todayISO = toISO(today.getFullYear(), today.getMonth(), today.getDate());
    const start = parsed ? value : todayISO;
    const first = inRange(start) ? start : (min ?? max ?? start);
    // Show the month that holds the focused day, even when the value is empty
    // and the last open browsed elsewhere; otherwise no day is tabbable.
    const shown = parseISO(first);
    if (shown) setView({ y: shown.y, m: shown.m });
    pendingFocus.current = true;
    setFocusDay(first);
    reposition();
    const onScroll = () => reposition();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    // Capture phase, and stop it there: an enclosing Modal also closes on
    // Escape from a document listener, and would lose the user's form.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  // Focus moves to the roving day only when asked: on open and after a grid key.
  // Month buttons, scroll and resize also change view/coords but must leave
  // focus where it is (APG date picker dialog).
  const pendingFocus = useRef(false);
  useEffect(() => {
    if (!pendingFocus.current || !open || !coords || !focusDay) return;
    const day = panelRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${focusDay}"]`);
    if (!day) return;
    pendingFocus.current = false;
    day.focus();
  }, [open, coords, focusDay, view]);

  const moveFocus = (target: string) => {
    const iso = min && target < min ? min : max && target > max ? max : target;
    const p = parseISO(iso);
    if (iso === focusDay) {
      // Home on a Sunday, End on a Saturday: nothing re-renders, so focus now
      // instead of leaving a pending move for the next scroll to fire.
      panelRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${iso}"]`)?.focus();
      return;
    }
    if (p && (p.y !== view.y || p.m !== view.m)) setView({ y: p.y, m: p.m });
    pendingFocus.current = true;
    setFocusDay(iso);
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const p = parseISO(focusDay);
    if (!p) return;
    const weekday = new Date(p.y, p.m, p.d).getDay();
    const moves: Record<string, () => string> = {
      ArrowLeft: () => shiftDays(focusDay, -1),
      ArrowRight: () => shiftDays(focusDay, 1),
      ArrowUp: () => shiftDays(focusDay, -7),
      ArrowDown: () => shiftDays(focusDay, 7),
      Home: () => shiftDays(focusDay, -weekday),
      End: () => shiftDays(focusDay, 6 - weekday),
      PageUp: () => shiftMonths(focusDay, e.shiftKey ? -12 : -1),
      PageDown: () => shiftMonths(focusDay, e.shiftKey ? 12 : 1),
    };
    const next = moves[e.key];
    if (!next) return;
    e.preventDefault();
    moveFocus(next());
  };

  // Keep Tab inside the open panel: it is portalled to <body>, so without this
  // Tab would walk the whole page before reaching it.
  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const stops = Array.from(
      panelRef.current.querySelectorAll<HTMLButtonElement>("button:not([disabled])"),
    ).filter((b) => b.tabIndex >= 0);
    if (stops.length === 0) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const firstWeekday = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  // The month buttons keep focus on themselves; the roving day follows the view.
  const showMonth = (n: number) => {
    const p = parseISO(focusDay);
    const next = p
      ? shiftMonths(focusDay, n)
      : toISO(
          view.m + n < 0 ? view.y - 1 : view.m + n > 11 ? view.y + 1 : view.y,
          (view.m + n + 12) % 12,
          1,
        );
    // Clamp into min/max so the month always holds a reachable day.
    const clamped = min && next < min ? min : max && next > max ? max : next;
    const q = parseISO(clamped)!;
    setView({ y: q.y, m: q.m });
    setFocusDay(clamped);
    // At the boundary the pressed button turns disabled and would drop focus to
    // <body>; hand focus to the day instead.
    const atStart = !!min && toISO(q.y, q.m, 1) <= min;
    const atEnd = !!max && toISO(q.y, q.m, new Date(q.y, q.m + 1, 0).getDate()) >= max;
    if ((n < 0 && atStart) || (n > 0 && atEnd)) pendingFocus.current = true;
  };
  const prevMonth = () => showMonth(-1);
  const nextMonth = () => showMonth(1);

  const display = parsed ? `${MONTHS_SHORT[parsed.m]} ${parsed.d}, ${parsed.y}` : "";
  const todayISO = toISO(today.getFullYear(), today.getMonth(), today.getDate());

  const isToday = (d: number) =>
    d === today.getDate() && view.m === today.getMonth() && view.y === today.getFullYear();
  const isSelected = (d: number) =>
    !!parsed && parsed.y === view.y && parsed.m === view.m && parsed.d === d;

  // Range checks compare ISO strings, which sort correctly by date and avoid
  // the timezone drift that comes from round-tripping through Date objects.
  const isOutOfRange = (d: number) => !inRange(toISO(view.y, view.m, d));

  // Month navigation stops at the month holding min/max: every earlier (later)
  // month would have no selectable day.
  const monthFullyBefore = !!min && toISO(view.y, view.m, 1) <= min;
  const monthFullyAfter = !!max && toISO(view.y, view.m, daysInMonth) >= max;

  return (
    <div
      className={`rd dp ${className}`}
      data-niche="code"
      data-mode={theme}
      data-size={size}
      data-open={open || undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="dp-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={labelId ? undefined : ariaLabel}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        aria-describedby={describedBy}
      >
        <span id={valueId} className="dp-value" data-placeholder={display ? undefined : ""}>
          {display || placeholder}
        </span>
        <LuCalendar className="dp-icon" aria-hidden="true" />
      </button>

      {open &&
        coords &&
        createPortal(
          // A token scope only: the panel lives in <body>, outside the page's .rd.
          <div className="rd dp-layer" data-niche="code" data-mode={theme}>
            {/* The dialog listens for Tab only to keep focus inside it (APG dialog pattern). */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={labelId ? undefined : ariaLabel}
              aria-labelledby={labelId}
              onKeyDown={onPanelKeyDown}
              style={{ top: coords.top, left: coords.left, width: coords.width }}
              className="dp-panel"
            >
              <div className="dp-head">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="dp-nav"
                  aria-label="Previous month"
                  disabled={monthFullyBefore}
                >
                  <LuChevronLeft aria-hidden="true" />
                </button>
                <strong className="dp-month" aria-live="polite">
                  {MONTHS[view.m]} {view.y}
                </strong>
                <button
                  type="button"
                  onClick={nextMonth}
                  className="dp-nav"
                  aria-label="Next month"
                  disabled={monthFullyAfter}
                >
                  <LuChevronRight aria-hidden="true" />
                </button>
              </div>

              <div className="dp-grid dp-weekdays" aria-hidden="true">
                {WEEKDAYS.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>

              <div className="dp-grid" onKeyDown={onGridKeyDown}>
                {cells.map((d, i) =>
                  d === null ? (
                    <span key={`e${i}`} />
                  ) : (
                    <button
                      key={d}
                      type="button"
                      className="dp-day"
                      data-iso={toISO(view.y, view.m, d)}
                      tabIndex={toISO(view.y, view.m, d) === focusDay ? 0 : -1}
                      aria-label={`${MONTHS[view.m]} ${d}, ${view.y}`}
                      aria-pressed={isSelected(d)}
                      aria-current={isToday(d) ? "date" : undefined}
                      disabled={isOutOfRange(d)}
                      onClick={() => {
                        if (isOutOfRange(d)) return;
                        onChange(toISO(view.y, view.m, d));
                        close(true);
                      }}
                    >
                      {d}
                    </button>
                  ),
                )}
              </div>

              <div className="dp-foot">
                <button
                  type="button"
                  className="dp-text-btn"
                  disabled={!inRange(todayISO)}
                  onClick={() => {
                    onChange(todayISO);
                    close(true);
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  className="dp-text-btn"
                  onClick={() => {
                    onChange("");
                    close(true);
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
