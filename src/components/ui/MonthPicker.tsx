import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import "@/redesign/redesign.css";
import "./datePicker.css";

interface MonthPickerProps {
  /** "YYYY-MM". */
  value: string;
  onChange: (value: string) => void;
  theme: "light" | "dark";
  ariaLabel?: string;
  /** Id of a visible label; the controls are then named by it. */
  labelId?: string;
  /** Id of a hint shown with the field; the month button is then described by it. */
  describedBy?: string;
  /** "sm" matches CustomSelect and DatePicker at size "sm" (14px text). */
  size?: "md" | "sm";
  className?: string;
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

const PANEL_W = 264;
const PANEL_H = 236; // approx, for the flip check

const pad = (n: number) => String(n).padStart(2, "0");
const toMonth = (y: number, m: number) => `${y}-${pad(m + 1)}`;

const parseMonth = (s: string): { y: number; m: number } | null => {
  const match = /^(\d{4})-(\d{2})$/.exec(s);
  if (!match) return null;
  const m = Number(match[2]) - 1;
  return m >= 0 && m < 12 ? { y: Number(match[1]), m } : null;
};

/** The month `n` months after "YYYY-MM". */
const shift = (month: string, n: number) => {
  const p = parseMonth(month);
  if (!p) return month;
  const total = p.y * 12 + p.m + n;
  return toMonth(Math.floor(total / 12), ((total % 12) + 12) % 12);
};

const thisMonth = () => {
  const d = new Date();
  return toMonth(d.getFullYear(), d.getMonth());
};

/**
 * Design-system month picker, the month sibling of DatePicker: a themed
 * replacement for `<input type="month">`, whose popup is an unstyled OS
 * surface. The arrows step one month; the name opens a year of months.
 * Emits and takes "YYYY-MM".
 */
export const MonthPicker: React.FC<MonthPickerProps> = ({
  value,
  onChange,
  theme,
  ariaLabel,
  labelId,
  describedBy,
  size = "md",
  className = "",
}) => {
  const valueId = useId();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const parsed = parseMonth(value);
  const [year, setYear] = useState(() => parsed?.y ?? new Date().getFullYear());
  // The month that holds the grid's single tab stop (roving tabindex).
  const [focusMonth, setFocusMonth] = useState(value);
  const pendingFocus = useRef(false);
  // Set once an arrow has stepped the month, so the live region below reads
  // the new month out then and not when the field first renders. Cleared as
  // the dialog opens: a month picked there is read out once, by the trigger
  // that focus returns to, not again by the live region.
  const [stepped, setStepped] = useState(false);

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
    if (top + PANEL_H > window.innerHeight - 8 && r.top - PANEL_H - 6 > 8) {
      top = r.top - PANEL_H - 6;
    }
    setCoords({ top, left, width });
  }, []);

  useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    setStepped(false);
    const start = parsed ? value : thisMonth();
    setYear(parseMonth(start)!.y);
    setFocusMonth(start);
    pendingFocus.current = true;
    reposition();
    const onMove = () => reposition();
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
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
    // Capture phase, and stop it there, as DatePicker does: an enclosing Modal
    // also closes on Escape and would lose the user's form.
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

  // Focus follows the roving month only on open and after a grid key, so the
  // year buttons keep focus when pressed.
  useEffect(() => {
    if (!pendingFocus.current || !open || !coords) return;
    const cell = panelRef.current?.querySelector<HTMLButtonElement>(`[data-month="${focusMonth}"]`);
    if (!cell) return;
    pendingFocus.current = false;
    cell.focus();
  }, [open, coords, focusMonth, year]);

  const pick = (month: string) => {
    onChange(month);
    close(true);
  };

  const moveFocus = (month: string) => {
    const p = parseMonth(month);
    if (p && p.y !== year) setYear(p.y);
    pendingFocus.current = true;
    setFocusMonth(month);
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -4,
      ArrowDown: 4,
      PageUp: -12,
      PageDown: 12,
    };
    const n = moves[e.key];
    if (n === undefined) return;
    e.preventDefault();
    moveFocus(shift(focusMonth, n));
  };

  const showYear = (n: number) => {
    setYear((y) => y + n);
    setFocusMonth((f) => shift(f, n * 12));
  };

  // Keep Tab inside the open panel: it is portalled to <body>.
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

  const display = parsed ? `${MONTHS[parsed.m]} ${parsed.y}` : "Select month";
  const current = thisMonth();

  const named = (action: string) =>
    labelId ? { "aria-label": undefined, "aria-labelledby": `${labelId} ${action}` } : {};
  const prevId = `${valueId}-prev`;
  const nextId = `${valueId}-next`;

  return (
    <div
      className={`rd dp mp ${className}`}
      data-niche="code"
      data-mode={theme}
      data-size={size}
      data-open={open || undefined}
    >
      <div className="mp-field">
        <button
          type="button"
          onClick={() => {
            if (!parsed) return;
            setStepped(true);
            onChange(shift(value, -1));
          }}
          className="mp-step"
          aria-label={`Previous month${ariaLabel ? `, ${ariaLabel}` : ""}`}
          {...named(prevId)}
        >
          <span id={prevId} hidden>
            previous month
          </span>
          <LuChevronLeft aria-hidden="true" />
        </button>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mp-trigger"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={labelId ? undefined : ariaLabel}
          aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
          aria-describedby={describedBy}
        >
          <span id={valueId} className="dp-value" data-placeholder={parsed ? undefined : ""}>
            {display}
          </span>
          <LuChevronDown className="mp-caret" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (!parsed) return;
            setStepped(true);
            onChange(shift(value, 1));
          }}
          className="mp-step"
          aria-label={`Next month${ariaLabel ? `, ${ariaLabel}` : ""}`}
          {...named(nextId)}
        >
          <span id={nextId} hidden>
            next month
          </span>
          <LuChevronRight aria-hidden="true" />
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {stepped ? display : ""}
      </span>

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
                  onClick={() => showYear(-1)}
                  className="dp-nav"
                  aria-label="Previous year"
                >
                  <LuChevronLeft aria-hidden="true" />
                </button>
                <strong className="dp-month" aria-live="polite">
                  {year}
                </strong>
                <button
                  type="button"
                  onClick={() => showYear(1)}
                  className="dp-nav"
                  aria-label="Next year"
                >
                  <LuChevronRight aria-hidden="true" />
                </button>
              </div>

              <div className="mp-grid" onKeyDown={onGridKeyDown}>
                {MONTHS_SHORT.map((label, m) => {
                  const month = toMonth(year, m);
                  return (
                    <button
                      key={month}
                      type="button"
                      data-month={month}
                      tabIndex={month === focusMonth ? 0 : -1}
                      aria-label={`${MONTHS[m]} ${year}`}
                      aria-pressed={month === value}
                      aria-current={month === current ? "date" : undefined}
                      onClick={() => pick(month)}
                      className="dp-day mp-month"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="dp-foot mp-foot">
                <button type="button" onClick={() => pick(current)} className="dp-text-btn">
                  This month
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
