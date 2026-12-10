import React, { useEffect, useRef } from "react";

export interface FilterPillTab {
  key: string;
  label: string;
  /** Optional count shown as a badge inside the pill. */
  count?: number;
}

interface FilterPillsProps {
  tabs: FilterPillTab[];
  active: string;
  onChange: (key: string) => void;
  theme: "light" | "dark";
  className?: string;
  /**
   * Makes the row a labelled navigation for switching views: one row that
   * scrolls sideways on phones (wrapping from sm up), 44px pills, and the
   * chosen pill kept in view. Without it the row is a plain filter bar.
   */
  navLabel?: string;
}

/**
 * Shared category/filter pill bar used across the admin dashboard (Skills,
 * Client Work, Invoices, Bookings, Journey, Education). One source of truth so
 * every tab's filter row looks and behaves identically.
 */
export const FilterPills: React.FC<FilterPillsProps> = ({
  tabs,
  active,
  onChange,
  theme,
  className = "",
  navLabel,
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  // The last active key scrolled for. Comparing keys, not a first-render flag,
  // keeps StrictMode's double effect from scrolling when the tab opens.
  const shown = useRef(active);
  useEffect(() => {
    if (shown.current === active) return;
    shown.current = active;
    if (!navLabel) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    activeRef.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [active, navLabel]);

  const row = navLabel
    ? // Bleeds to the screen edge on phones so the row reads as scrollable.
      // The padding holds the focus outline (4px) and most of the active pill's
      // shadow inside the scroll box; from sm up the row wraps and clips nothing.
      "flex flex-nowrap overflow-x-auto scroll-px-4 -mx-4 px-4 py-2 gap-2 sm:mx-0 sm:px-0 sm:py-0 sm:flex-wrap sm:overflow-visible sm:gap-3"
    : "flex flex-wrap gap-2 sm:gap-3";
  const pills = (
    <div className={navLabel ? row : `${row} ${className}`}>
      {tabs.map((t) => {
        const isActive = t.key === active;
        return (
          <button
            key={t.key}
            ref={isActive ? activeRef : undefined}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(t.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition duration-200 ${
              navLabel ? "min-h-11 shrink-0 whitespace-nowrap " : ""
            }${
              isActive
                ? theme === "dark"
                  ? "bg-gradient-to-r from-oceanic-600 to-oceanic-900 border-oceanic-500/50 text-white shadow-lg shadow-oceanic-500/20"
                  : "bg-gradient-to-r from-oceanic-500 to-oceanic-900 border-oceanic-500/50 text-white shadow-lg shadow-oceanic-500/20"
                : theme === "dark"
                  ? "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                  : "bg-white/60 border-slate-300/50 text-slate-700 hover:bg-white/90"
            }`}
          >
            {t.label}
            {typeof t.count === "number" && (
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded-lg ${
                  isActive
                    ? "bg-white/20 text-white"
                    : theme === "dark"
                      ? "bg-oceanic-500/30 text-oceanic-100"
                      : "bg-oceanic-400/20 text-oceanic-700"
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
  return navLabel ? (
    <nav aria-label={navLabel} className={className}>
      {pills}
    </nav>
  ) : (
    pills
  );
};
