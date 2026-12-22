import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LuCheck, LuChevronsUpDown, LuSearch } from "react-icons/lu";
import "@/redesign/redesign.css";
import "./customSelect.css";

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
  /** A filter box on top. Unset: on for long lists (more than 12 options). */
  searchable?: boolean;
  ariaLabel?: string;
  /**
   * Id of a visible label. The trigger is then named by that label plus the
   * selected value ("Source, All sources"); ariaLabel alone hides the value.
   */
  labelId?: string;
  /** Id of a hint that describes the trigger. */
  describedBy?: string;
  /** "sm" matches the compact filter bars (py-2, text-sm). */
  size?: "md" | "sm";
  className?: string;
}

/** Long lists get the filter box unless a caller says otherwise. */
const SEARCH_FROM = 13;

/**
 * Design-system dropdown — a styled, accessible replacement for a native
 * <select>. Supports grouped options, per-option icons, type-to-filter search,
 * and keyboard navigation (↑/↓/Enter/Escape; Home/End and PageUp/PageDown on
 * the trigger; Space picks and letters jump when not searchable).
 *
 * The look is the redesign's "quiet" menu: a field like the others, a grey
 * hover row and a plain tick on the chosen option; long lists add a filter box
 * and key hints. The root carries the redesign tokens itself (rd + data-mode),
 * so it looks the same inside the dashboard, its older modals and the site.
 */
export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  groups,
  options,
  placeholder = "Select…",
  theme,
  searchable: searchableProp,
  ariaLabel,
  labelId,
  describedBy,
  size = "md",
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingJump = useRef(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [placeAbove, setPlaceAbove] = useState(false);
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

  const optionCount = useMemo(
    () => allGroups.reduce((n, g) => n + g.options.length, 0),
    [allGroups],
  );
  const searchable = searchableProp ?? optionCount >= SEARCH_FROM;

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
    // A letter typed on the closed trigger opens it on the matching option.
    const jump = pendingJump.current;
    pendingJump.current = -1;
    setHighlight(jump >= 0 ? jump : idx >= 0 ? idx : 0);
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep highlight in range as the filtered list shrinks.
  useEffect(() => {
    setHighlight((h) => Math.min(h, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  // Keep the highlighted option in view as the keys move it through a long list.
  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listboxId}-opt-${highlight}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlight, listboxId]);

  // Typeahead on short lists: letters jump to the next option starting with them.
  const typed = useRef({ text: "", at: 0 });
  const typeahead = (key: string, from: number) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 700 ? key : t.text + key;
    t.at = now;
    const want = t.text.toLowerCase();
    const n = flat.length;
    // A repeated single letter cycles; a longer prefix starts from the current option.
    const start = t.text.length === 1 ? from + 1 : from;
    for (let i = 0; i < n; i++) {
      const idx = (start + i) % n;
      if (flat[idx].label.toLowerCase().startsWith(want)) return idx;
    }
    return -1;
  };

  // Close when focus leaves the control (Tab away), so an open panel never
  // covers the next focusable field.
  const onBlur = (e: React.FocusEvent) => {
    if (!rootRef.current?.contains(e.relatedTarget as HTMLElement | null)) setOpen(false);
  };

  const optionId = (idx: number) => `${listboxId}-opt-${idx}`;

  // The search box unmounts on close; return focus to the trigger so it never
  // drops to <body>.
  // Near the bottom of a drawer or a page the menu would run under a pinned
  // footer or off the scroll area: open it upward when there is more room
  // above, else scroll the area so the whole menu shows.
  useLayoutEffect(() => {
    if (!open) {
      setPlaceAbove(false);
      return;
    }
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    let top = 0;
    let bottom = window.innerHeight;
    for (let el = trigger.parentElement; el; el = el.parentElement) {
      if (/(auto|scroll|hidden)/.test(window.getComputedStyle(el).overflowY)) {
        const r = el.getBoundingClientRect();
        top = Math.max(top, r.top);
        bottom = Math.min(bottom, r.bottom);
        break;
      }
    }
    const t = trigger.getBoundingClientRect();
    const below = bottom - t.bottom;
    const above = t.top - top;
    const needed = panel.offsetHeight + 12;
    if (below < needed && above > below) setPlaceAbove(true);
    else if (below < needed) panel.scrollIntoView?.({ block: "nearest" });
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const commit = (val: string) => {
    onChange(val);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const letter =
      !searchable && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
      } else if (letter) {
        e.preventDefault();
        pendingJump.current = typeahead(
          e.key,
          flat.findIndex((o) => o.value === value),
        );
        setOpen(true);
      }
      return;
    }
    if (letter) {
      e.preventDefault();
      const idx = typeahead(e.key, highlight);
      if (idx >= 0) setHighlight(idx);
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
    } else if (e.key === "PageDown" || e.key === "PageUp") {
      e.preventDefault();
      setHighlight((h) =>
        e.key === "PageDown" ? Math.min(h + 7, flat.length - 1) : Math.max(h - 7, 0),
      );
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
        // Mousedown would move focus and close the panel; the pick happens on
        // click, which screen readers and voice control also send.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => commit(opt.value)}
        className="sel-opt"
      >
        <span className="sel-main">
          {opt.icon && (
            <span className="sel-icon" aria-hidden="true">
              {opt.icon}
            </span>
          )}
          <span className="sel-label">{opt.label}</span>
        </span>
        {opt.meta && (
          <span className="sel-meta" data-meta="">
            {opt.meta}
          </span>
        )}
        <LuCheck className="sel-tick" aria-hidden="true" />
      </li>
    );
  };

  return (
    <div
      ref={rootRef}
      className={`rd sel ${className}`}
      data-niche="code"
      data-mode={theme}
      data-size={size}
      data-open={open || undefined}
      onBlur={onBlur}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        className="sel-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        // With a filter box, the box owns the active option while open.
        aria-activedescendant={
          open && !searchable && flat[highlight] ? optionId(highlight) : undefined
        }
        aria-label={labelId ? undefined : ariaLabel}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        aria-describedby={describedBy}
      >
        <span className="sel-main">
          {selected?.icon && (
            <span className="sel-icon" aria-hidden="true">
              {selected.icon}
            </span>
          )}
          <span id={valueId} className="sel-label" data-placeholder={selected ? undefined : ""}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        {selected?.meta && (
          <span className="sel-meta" data-meta="">
            {selected.meta}
          </span>
        )}
        <LuChevronsUpDown className="sel-chev" aria-hidden="true" />
      </button>

      {open && (
        // Keep focus on the trigger when the pointer lands on a group header, the
        // "No matches" row or the padding; otherwise focus-out would close the panel.
        // The search box still takes focus.
        <div
          ref={panelRef}
          className="sel-panel"
          data-place={placeAbove ? "above" : undefined}
          onMouseDown={(e) => {
            if (e.target !== searchRef.current) e.preventDefault();
          }}
        >
          {searchable && (
            <div className="sel-search">
              <LuSearch aria-hidden="true" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Type to filter"
                aria-label="Filter the list"
                role="combobox"
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={flat[highlight] ? optionId(highlight) : undefined}
              />
              <kbd aria-hidden="true">esc</kbd>
            </div>
          )}

          <ul
            role="listbox"
            aria-label={labelId ? undefined : ariaLabel}
            aria-labelledby={labelId}
            id={listboxId}
            className="sel-list"
          >
            {flat.length === 0 && (
              <li role="presentation" className="sel-empty" aria-hidden="true">
                No matches
              </li>
            )}
            {filteredGroups.map((g, gi) =>
              g.group ? (
                // A listbox may only hold options and groups, so each heading names
                // a role="group" instead of sitting in the list as a bare item.
                <li key={g.group} role="presentation">
                  <ul role="group" aria-labelledby={`${listboxId}-g-${gi}`}>
                    <li role="presentation" id={`${listboxId}-g-${gi}`} className="sel-group">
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
          {searchable && (
            <p className="sr-only" role="status">
              {query.trim()
                ? flat.length === 0
                  ? "No matches"
                  : `${flat.length} ${flat.length === 1 ? "result" : "results"}`
                : ""}
            </p>
          )}
          {searchable && (
            <p className="sel-keys" aria-hidden="true">
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> move
              </span>
              <span>
                <kbd>↵</kbd> choose
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};
