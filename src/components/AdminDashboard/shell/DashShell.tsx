/* global HTMLDialogElement */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  LuCalendar,
  LuChevronRight,
  LuEllipsis,
  LuInbox,
  LuLayoutDashboard,
  LuLogOut,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuSearch,
  LuX,
} from "react-icons/lu";
import { ThemeButton } from "@/redesign/code/Header";
import type { TabType } from "../SidebarParts/types";
import { ABOUT_TAB_LABELS, groupOf, itemFor, titleFor, visibleGroups, type NavGroup } from "./nav";
import type { GroupId, NavItem } from "./nav";
import { tabSearch } from "./useTabParam";
import { CommandMenu } from "./CommandMenu";
import { NotificationBell } from "./NotificationBell";
import type { NotificationItem } from "../useNotifications";
import "./bell.css";
import "@/redesign/redesign.css";
import "./dash.css";

const COL_KEY = "oc-admin-sidebar-collapsed";

interface Props {
  tab: TabType;
  onTab: (tab: TabType) => void;
  isReadOnly: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onSignOut?: () => void;
  /** Shown as a count beside a tab: new messages, pending bookings. */
  counts?: Partial<Record<TabType, number>>;
  /** What's waiting, for the bell. Left out on the read-only dashboard. */
  notifications?: NotificationItem[];
  /** The old per-tab filter, for the tabs that still read it. */
  filter?: { value: string; onChange: (value: string) => void } | null;
  children: ReactNode;
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/**
 * The dashboard frame (plan of 2026-12-13): on desktop an icon rail with the
 * six groups and a column with the open group's tabs; on a phone a bottom bar
 * (Today, Messages, Bookings, Search, More) and a More sheet with everything.
 * ⌘K or Ctrl K opens the command menu anywhere.
 */
export function DashShell({
  tab,
  onTab,
  isReadOnly,
  theme,
  onToggleTheme,
  onSignOut,
  counts = {},
  notifications,
  filter,
  children,
}: Props) {
  const [params] = useSearchParams();
  const groups = visibleGroups(isReadOnly);
  // The open group as this viewer sees it: the read-only dashboard never
  // lists a private tab, not even in the column.
  const group = groups.find((g) => g.id === groupOf(tab).id) ?? groups[0];
  const title = titleFor(tab);
  const item = itemFor(tab);
  const mainRef = useRef<HTMLElement>(null);

  const [colHidden, setColHidden] = useState(() => {
    try {
      return window.localStorage.getItem(COL_KEY) === "true";
    } catch {
      return false;
    }
  });
  const toggleCol = () =>
    setColHidden((prev) => {
      try {
        window.localStorage.setItem(COL_KEY, String(!prev));
      } catch {
        /* private mode: the choice lasts for this visit only */
      }
      return !prev;
    });

  // The rail takes you back to the tab you last had open in each group.
  const [lastInGroup, setLastInGroup] = useState<Partial<Record<GroupId, TabType>>>({});
  useEffect(() => {
    setLastInGroup((prev) => (prev[group.id] === tab ? prev : { ...prev, [group.id]: tab }));
  }, [group.id, tab]);
  const railTarget = (g: NavGroup): TabType =>
    g.id === group.id ? tab : (lastInGroup[g.id] ?? g.items[0].tabs[0]);

  const href = (t: TabType) => ({ search: tabSearch(params, t) });

  // Where she is: the group, then the page (About page's tabs add a level).
  const crumbs: { label: string; icon: NavItem["icon"]; to?: TabType }[] = [
    { label: group.label, icon: group.icon, to: group.items[0].tabs[0] },
  ];
  if (item.label !== group.label)
    crumbs.push({ label: item.label, icon: item.icon, to: item.tabs[0] });
  if (title !== item.label) crumbs.push({ label: title, icon: item.icon });

  const [cmdOpen, setCmdOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // A new tab starts at the top of the page, and the window title names it,
  // so a screen reader hears where a link went.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.title = `${title} · Dashboard`;
  }, [tab, title]);

  // From the command menu or the More sheet, focus follows you to the page.
  const goAndFocus = useCallback(
    (t: TabType) => {
      onTab(t);
      requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
    },
    [onTab],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSheetOpen(false);
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const count = (it: NavItem) => it.tabs.reduce((n, t) => n + (counts[t] ?? 0), 0);
  const groupCount = (g: NavGroup) => g.items.reduce((n, it) => n + count(it), 0);
  const shortcut = isMac() ? "⌘K" : "Ctrl K";

  const bar: { tab: TabType; label: string; icon: typeof LuInbox }[] = [
    { tab: "overview", label: "Today", icon: LuLayoutDashboard },
    { tab: "messages", label: "Messages", icon: LuInbox },
    ...(isReadOnly ? [] : [{ tab: "bookings" as TabType, label: "Bookings", icon: LuCalendar }]),
  ];

  return (
    <div className="dash" data-col={colHidden ? "hidden" : "shown"}>
      <a className="skip" href="#dash-main">
        Skip to content
      </a>

      <div className="dash-side">
        <nav className="dash-rail" aria-label="Sections">
          <span className="dash-mark" aria-hidden="true" />
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list">
            {groups.map((g) => {
              const Icon = g.icon;
              const n = groupCount(g);
              return (
                <li key={g.id}>
                  <Link
                    to={href(railTarget(g))}
                    className="dash-rail-btn"
                    aria-current={g.id === group.id ? "true" : undefined}
                    title={g.label}
                  >
                    <Icon aria-hidden="true" />
                    <span className="sr-only">
                      {g.label}
                      {n > 0 ? `, ${n} waiting` : ""}
                    </span>
                    {n > 0 && <span className="dash-dot" aria-hidden="true" />}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="dash-rail-foot">
            <button
              type="button"
              className="dash-rail-btn"
              aria-expanded={!colHidden}
              aria-controls="dash-col"
              title={colHidden ? "Show tab names" : "Hide tab names"}
              onClick={toggleCol}
            >
              {colHidden ? (
                <LuPanelLeftOpen aria-hidden="true" />
              ) : (
                <LuPanelLeftClose aria-hidden="true" />
              )}
              <span className="sr-only">Tab names</span>
            </button>
          </div>
        </nav>

        <nav id="dash-col" className="dash-col" aria-label={group.label} hidden={colHidden}>
          <p className="dash-col-h">{group.label}</p>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list">
            {group.items.map((it) => (
              <ColItem
                key={it.id}
                item={it}
                to={href(it.tabs[0])}
                current={it.id === item.id}
                count={count(it)}
              />
            ))}
          </ul>
          {onSignOut && (
            <div className="dash-col-foot">
              <button type="button" className="dash-item" onClick={onSignOut}>
                <LuLogOut aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </nav>
      </div>

      <div className="dash-body">
        <header className="dash-top">
          <nav className="dash-crumbs" aria-label="Breadcrumb">
            <span className="dash-mark dash-mark-phone" aria-hidden="true" />
            <ol>
              {crumbs.map((c, i) => {
                const Icon = c.icon;
                const last = i === crumbs.length - 1;
                return (
                  <li key={c.label} className={last ? "dash-crumb-now" : "dash-crumb-up"}>
                    {last ? (
                      <span className="dash-crumb" aria-current="page">
                        <span className="dash-crumb-chip" aria-hidden="true">
                          <Icon />
                        </span>
                        <span className="dash-crumb-text">{c.label}</span>
                      </span>
                    ) : (
                      <>
                        {c.to && c.to !== tab ? (
                          <Link to={href(c.to)} className="dash-crumb">
                            <Icon aria-hidden="true" />
                            <span className="dash-crumb-text">{c.label}</span>
                          </Link>
                        ) : (
                          <span className="dash-crumb">
                            <Icon aria-hidden="true" />
                            <span className="dash-crumb-text">{c.label}</span>
                          </span>
                        )}
                        <LuChevronRight className="dash-crumb-sep" aria-hidden="true" />
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="dash-top-end">
            {filter && (
              <label className="dash-filter">
                <span className="sr-only">Filter {title.toLowerCase()}</span>
                <LuSearch aria-hidden="true" />
                <input
                  type="search"
                  value={filter.value}
                  placeholder={`Filter ${title.toLowerCase()}`}
                  onChange={(e) => filter.onChange(e.target.value)}
                />
              </label>
            )}
            <button
              type="button"
              className="dash-cmd-btn"
              aria-haspopup="dialog"
              aria-keyshortcuts={isMac() ? "Meta+K" : "Control+K"}
              onClick={() => setCmdOpen(true)}
            >
              <LuSearch aria-hidden="true" />
              <span>Search</span>
              <kbd className="dash-kbd" aria-hidden="true">
                {shortcut}
              </kbd>
            </button>
            {notifications && <NotificationBell items={notifications} />}
            <ThemeButton resolved={theme} choose={onToggleTheme} />
          </div>
        </header>

        <main id="dash-main" ref={mainRef} tabIndex={-1} className="dash-main">
          {item.id === "about-page" && (
            <nav className="dash-subtabs" aria-label="About page tabs">
              {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
              <ul role="list">
                {item.tabs.map((t) => (
                  <li key={t}>
                    <Link
                      to={href(t)}
                      className="dash-subtab"
                      aria-current={t === tab ? "page" : undefined}
                    >
                      {ABOUT_TAB_LABELS[t]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {children}
        </main>
      </div>

      <nav className="dash-bar" aria-label="Quick">
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ul role="list">
          {bar.map((b) => {
            const Icon = b.icon;
            const n = counts[b.tab] ?? 0;
            return (
              <li key={b.tab}>
                <Link
                  to={href(b.tab)}
                  className="dash-bar-btn"
                  aria-current={b.tab === tab ? "page" : undefined}
                >
                  <span className="dash-bar-icon">
                    <Icon aria-hidden="true" />
                    {n > 0 && (
                      <span className="dash-badge" aria-hidden="true">
                        {n > 99 ? "99+" : n}
                      </span>
                    )}
                  </span>
                  <span>{b.label}</span>
                  {n > 0 && <span className="sr-only">, {n} new</span>}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              className="dash-bar-btn"
              aria-haspopup="dialog"
              onClick={() => setCmdOpen(true)}
            >
              <span className="dash-bar-icon">
                <LuSearch aria-hidden="true" />
              </span>
              <span>Search</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="dash-bar-btn"
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
              onClick={() => setSheetOpen(true)}
            >
              <span className="dash-bar-icon">
                <LuEllipsis aria-hidden="true" />
              </span>
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      <MoreSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        groups={groups}
        current={item.id}
        href={href}
        count={count}
        onPick={() => {
          setSheetOpen(false);
          requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
        }}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onSignOut={onSignOut}
      />

      <CommandMenu
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        isReadOnly={isReadOnly}
        theme={theme}
        onGo={goAndFocus}
        onToggleTheme={onToggleTheme}
        onSignOut={onSignOut}
      />
    </div>
  );
}

function ColItem({
  item,
  to,
  current,
  count,
}: {
  item: NavItem;
  to: { search: string };
  current: boolean;
  count: number;
}) {
  const Icon = item.icon;
  return (
    <li>
      <Link to={to} className="dash-item" aria-current={current ? "page" : undefined}>
        <Icon aria-hidden="true" />
        <span>{item.label}</span>
        {count > 0 && (
          <span className="dash-count">
            {count}
            <span className="sr-only"> waiting</span>
          </span>
        )}
      </Link>
    </li>
  );
}

function MoreSheet({
  open,
  onClose,
  groups,
  current,
  href,
  count,
  onPick,
  theme,
  onToggleTheme,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  current: NavItem["id"];
  href: (t: TabType) => { search: string };
  count: (it: NavItem) => number;
  onPick: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onSignOut?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    // Clicking the backdrop closes it; Escape is the keyboard's way out.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="dash-sheet"
      aria-labelledby="dash-sheet-h"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dash-sheet-top">
        <h2 id="dash-sheet-h">Everything</h2>
        <button type="button" className="dash-sheet-x" aria-label="Close" onClick={onClose}>
          <LuX aria-hidden="true" />
        </button>
      </div>
      {groups.map((g) => (
        <div key={g.id} className="dash-sheet-group">
          <h3 id={`dash-sheet-${g.id}`}>{g.label}</h3>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list">
            {g.items.map((it) => {
              const Icon = it.icon;
              const n = count(it);
              return (
                <li key={it.id}>
                  <Link
                    to={href(it.tabs[0])}
                    className="dash-sheet-item"
                    aria-current={it.id === current ? "page" : undefined}
                    onClick={(e) => {
                      // Cmd or Ctrl click opens a new tab: leave the sheet as it is.
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                      onPick();
                    }}
                  >
                    <Icon aria-hidden="true" />
                    <span className="dash-sheet-text">
                      <span className="dash-sheet-label">{it.label}</span>
                      <span className="dash-sheet-hint">{it.hint}</span>
                    </span>
                    {n > 0 && (
                      <span className="dash-count">
                        {n}
                        <span className="sr-only"> waiting</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="dash-sheet-foot">
        <ThemeButton resolved={theme} choose={onToggleTheme} withLabel />
        {onSignOut && (
          <button type="button" className="dash-item" onClick={onSignOut}>
            <LuLogOut aria-hidden="true" />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </dialog>
  );
}
