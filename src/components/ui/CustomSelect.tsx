import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { FaChevronDown, FaCheck, FaSearch } from "react-icons/fa";

export interface SelectOption {
  value: string;
  label: string;
  /** Optional leading visual (e.g. a skill icon). */
  icon?: React.ReactNode;
  /** Optional trailing detail, such as a zone's local time. */
  meta?: React.ReactNode;
}

export interface SelectGroup {
  group: string;
  options: SelectOption[];
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  /** Grouped options (rendered with group headers). */
  groups?: SelectGroup[];
  /** Flat options (alternative to groups). */
  options?: SelectOption[];
  placeholder?: string;
  theme: "light" | "dark";
  searchable?: boolean;
  ariaLabel?: string;
  /**
   * Id of a visible label. The trigger is then named by that label plus the
   * selected value ("Source, All sources"); ariaLabel alone hides the value.
   */
  labelId?: string;
  /** "sm" matches the compact filter bars (py-2, text-sm). */
  size?: "md" | "sm";
  className?: string;
}

/**
 * Design-system dropdown — a styled, accessible replacement for a native
 * <select>. Supports grouped options, per-option icons, type-to-filter search,
 * and keyboard navigation (↑/↓/Enter/Escape; Home/End on the trigger; Space
 * picks when not searchable). Themed with oceanic/slate to match the rest of
 * the admin UI.
 */
export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  groups,
  options,
  placeholder = "Select…",
  theme,
  searchable = false,
  ariaLabel,
  labelId,
  size = "md",
  className = "",
}) => {
  const dark = theme === "dark";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();
  const valueId = useId();

  const allGroups: SelectGroup[] = useMemo(
    () => groups ?? (options ? [{ group: "", options }] : []),
    [groups, options],
  );

  // Flatten + filter by the search query.
  const filteredGroups: SelectGroup[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allGroups;
    return allGroups
      .map((g) => ({
        group: g.group,
        options: g.options.filter((o) => o.label.toLowerCase().includes(q)),
      }))
      .filter((g) => g.options.length > 0);
  }, [allGroups, query]);

  const flat: SelectOption[] = useMemo(
    () => filteredGroups.flatMap((g) => g.options),
    [filteredGroups],
  );

  const selected = useMemo(
    () => allGroups.flatMap((g) => g.options).find((o) => o.value === value),
    [allGroups, value],
  );

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as HTMLElement)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // On open: focus search, reset highlight to the current selection.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    const idx = flat.findIndex((o) => o.value === value);
    setHighlight(idx >= 0 ? idx : 0);
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep highlight in range as the filtered list shrinks.
  useEffect(() => {
    setHighlight((h) => Math.min(h, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  // Close when focus leaves the control (Tab away), so an open panel never
  // covers the next focusable field.
  const onBlur = (e: React.FocusEvent) => {
    if (!rootRef.current?.contains(e.relatedTarget as HTMLElement | null)) setOpen(false);
  };

  const optionId = (idx: number) => `${listboxId}-opt-${idx}`;

  // The search box unmounts on close; return focus to the trigger so it never
  // drops to <body>.
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const commit = (val: string) => {
    onChange(val);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      // Stop here so an enclosing Modal's document listener doesn't close too.
      e.stopPropagation();
      close();
    } else if ((e.key === "Home" || e.key === "End") && e.target === triggerRef.current) {
      // In the search box Home/End keep moving the text cursor.
      e.preventDefault();
      setHighlight(e.key === "Home" ? 0 : Math.max(0, flat.length - 1));
    } else if (e.key === " " && !searchable) {
      // preventDefault also cancels the button's keyup click, which would
      // otherwise toggle the panel shut without choosing.
      e.preventDefault();
      const opt = flat[highlight];
      if (opt) commit(opt.value);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = flat[highlight];
      if (opt) commit(opt.value);
    }
  };

  const sizeClass = size === "sm" ? "px-3 py-2 rounded-lg text-sm" : "px-4 py-3 rounded-xl";
  const triggerClass = `w-full flex items-center justify-between gap-2 ${sizeClass} border transition-all duration-200 focus:outline-none focus:ring-2 ${
    dark
      ? "bg-gray-800/80 border-gray-700 text-white focus:border-oceanic-400 focus:ring-oceanic-400"
      : "bg-white/50 border-oceanic-200/50 text-slate-900 focus:ring-oceanic-600"
  }`;

  const panelClass = `absolute z-50 mt-2 w-full rounded-xl border shadow-xl overflow-hidden ${
    dark ? "bg-gray-800 border-gray-700" : "bg-white border-slate-200"
  }`;

  let runningIndex = -1;
  const renderOption = (opt: SelectOption) => {
    runningIndex += 1;
    const idx = runningIndex;
    const isSel = opt.value === value;
    const isHi = idx === highlight;
    return (
      <li
        key={opt.value}
        id={optionId(idx)}
        role="option"
        aria-selected={isSel}
        data-active={isHi || undefined}
        onMouseEnter={() => setHighlight(idx)}
        onMouseDown={(e) => {
          e.preventDefault();
          commit(opt.value);
        }}
        className={`flex items-center justify-between gap-2 mx-1 px-3 py-2 rounded-lg text-sm cursor-pointer ${
          isHi
            ? dark
              ? "bg-oceanic-500/20 text-white shadow-[inset_3px_0_0_theme(colors.oceanic.400)]"
              : "bg-oceanic-500/10 text-slate-900 shadow-[inset_3px_0_0_theme(colors.oceanic.600)]"
            : dark
              ? "text-slate-200"
              : "text-slate-700"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {opt.icon && (
            <span className="flex-shrink-0" aria-hidden="true">
              {opt.icon}
            </span>
          )}
          <span className="truncate">{opt.label}</span>
        </span>
        {opt.meta && (
          <span className="ml-auto flex-shrink-0" data-meta="">
            {opt.meta}
          </span>
        )}
        {isSel && <FaCheck className="flex-shrink-0 text-xs text-oceanic-400" />}
      </li>
    );
  };

  return (
    <div ref={rootRef} className={`relative ${className}`} onBlur={onBlur}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        className={triggerClass}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && flat[highlight] ? optionId(highlight) : undefined}
        aria-label={labelId ? undefined : ariaLabel}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected?.icon && (
            <span className="flex-shrink-0" aria-hidden="true">
              {selected.icon}
            </span>
          )}
          <span
            id={valueId}
            className={`truncate ${selected ? "" : dark ? "text-gray-400" : "text-slate-500"}`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        {selected?.meta && (
          <span className="ml-auto flex-shrink-0" data-meta="">
            {selected.meta}
          </span>
        )}
        <FaChevronDown
          className={`flex-shrink-0 text-xs transition-transform duration-200 ${
            open ? "rotate-180" : ""
          } ${dark ? "text-slate-400" : "text-slate-500"}`}
        />
      </button>

      {open && (
        // Keep focus on the trigger when the pointer lands on a group header, the
        // "No matches" row or the padding; otherwise focus-out would close the panel.
        // The search box still takes focus.
        <div
          className={panelClass}
          onMouseDown={(e) => {
            if (e.target !== searchRef.current) e.preventDefault();
          }}
        >
          {searchable && (
            <div
              className={`flex items-center gap-2 px-3 py-2 border-b ${
                dark ? "border-gray-700" : "border-slate-200"
              }`}
            >
              <FaSearch className={`text-xs ${dark ? "text-slate-500" : "text-slate-400"}`} />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Search…"
                className={`w-full bg-transparent text-sm focus:outline-none ${
                  dark ? "text-white placeholder-gray-400" : "text-slate-900 placeholder-slate-500"
                }`}
              />
            </div>
          )}

          <ul
            role="listbox"
            aria-label={labelId ? undefined : ariaLabel}
            aria-labelledby={labelId}
            id={listboxId}
            className="max-h-72 overflow-y-auto py-1"
          >
            {flat.length === 0 && (
              <li
                role="presentation"
                className={`px-4 py-3 text-sm ${dark ? "text-slate-400" : "text-slate-600"}`}
              >
                No matches
              </li>
            )}
            {filteredGroups.map((g, gi) =>
              g.group ? (
                // A listbox may only hold options and groups, so each heading names
                // a role="group" instead of sitting in the list as a bare item.
                <li key={g.group} role="presentation">
                  <ul role="group" aria-labelledby={`${listboxId}-g-${gi}`}>
                    <li
                      role="presentation"
                      id={`${listboxId}-g-${gi}`}
                      className={`px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider ${
                        dark ? "text-slate-400" : "text-slate-600"
                      }`}
                    >
                      {g.group}
                    </li>
                    {g.options.map(renderOption)}
                  </ul>
                </li>
              ) : (
                <React.Fragment key="__flat">{g.options.map(renderOption)}</React.Fragment>
              ),
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
