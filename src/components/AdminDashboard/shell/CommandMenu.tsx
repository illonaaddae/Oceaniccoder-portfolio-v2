/* global HTMLDialogElement */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuSearch } from "react-icons/lu";
import type { TabType } from "../SidebarParts/types";
import { buildCommands, filterCommands, type Command } from "./commands";

interface Props {
  open: boolean;
  onClose: () => void;
  isReadOnly: boolean;
  theme: "light" | "dark";
  onGo: (tab: TabType) => void;
  onToggleTheme: () => void;
  onSignOut?: () => void;
}

/**
 * ⌘K: go to any tab, switch theme or sign out. The native <dialog> gives the
 * focus trap, Escape and focus back to whatever opened it. The field is a
 * combobox over a listbox: arrows move, Enter chooses, typing filters.
 */
export function CommandMenu({
  open,
  onClose,
  isReadOnly,
  theme,
  onGo,
  onToggleTheme,
  onSignOut,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const all = useMemo(
    () => buildCommands({ isReadOnly, theme, canSignOut: !!onSignOut }),
    [isReadOnly, theme, onSignOut],
  );
  const rows = useMemo(() => filterCommands(all, query), [all, query]);
  const current = rows[Math.min(active, rows.length - 1)];

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setQuery("");
      setActive(0);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!current) return;
    document.getElementById(`dash-cmd-${current.id}`)?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  const choose = (row: Command) => {
    onClose();
    if (row.kind === "tab") onGo(row.tab);
    else if (row.kind === "theme") onToggleTheme();
    else onSignOut?.();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (rows.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (Math.min(i, rows.length - 1) + step + rows.length) % rows.length);
    } else if (e.key === "Home" && rows.length) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End" && rows.length) {
      e.preventDefault();
      setActive(rows.length - 1);
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      choose(current);
    }
  };

  return (
    // Clicking the backdrop closes it; Escape is the keyboard's way out.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="dash-cmd"
      aria-label="Search the dashboard"
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dash-cmd-field">
        <LuSearch aria-hidden="true" />
        <input
          type="text"
          role="combobox"
          aria-label="Go to a tab or run an action"
          aria-expanded={rows.length > 0}
          aria-controls={rows.length > 0 ? "dash-cmd-list" : undefined}
          aria-autocomplete="list"
          aria-activedescendant={current ? `dash-cmd-${current.id}` : undefined}
          placeholder="Go to a tab or run an action"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd className="dash-kbd" aria-hidden="true">
          Esc
        </kbd>
      </div>

      {rows.length > 0 ? (
        <ul id="dash-cmd-list" role="listbox" aria-label="Results" className="dash-cmd-list">
          {rows.map((row, i) => {
            const Icon = row.icon;
            const selected = row === current;
            const startsGroup = i === 0 || rows[i - 1].group !== row.group;
            return (
              // The field handles the keys for the list (aria-activedescendant).
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={row.id}
                id={`dash-cmd-${row.id}`}
                role="option"
                aria-selected={selected}
                data-first={startsGroup || undefined}
                className="dash-cmd-row"
                onMouseMove={() => setActive(i)}
                onClick={() => choose(row)}
              >
                <Icon aria-hidden="true" />
                <span className="dash-cmd-label">{row.label}</span>
                <span className="dash-cmd-group">{row.group}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="dash-cmd-empty">Nothing matches “{query.trim()}”.</p>
      )}
      <p className="sr-only" aria-live="polite">
        {rows.length === 1 ? "1 result" : `${rows.length} results`}
      </p>
    </dialog>
  );
}
