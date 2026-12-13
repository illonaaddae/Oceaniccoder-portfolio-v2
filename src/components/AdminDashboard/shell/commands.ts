import type { IconType } from "react-icons";
import { LuLogOut, LuMoon, LuSun } from "react-icons/lu";
import type { TabType } from "../SidebarParts/types";
import { ABOUT_TAB_LABELS, visibleGroups } from "./nav";

/** One row in the ⌘K menu: a tab to open, or an action to run. */
export type Command =
  | { kind: "tab"; id: string; label: string; group: string; icon: IconType; tab: TabType }
  | { kind: "theme" | "signout"; id: string; label: string; group: string; icon: IconType };

/**
 * Every row the ⌘K menu can show: each visible tab (the About page's five
 * tabs one by one), then the theme switch, then Sign out when there is one.
 */
export function buildCommands(opts: {
  isReadOnly: boolean;
  theme: "light" | "dark";
  canSignOut: boolean;
}): Command[] {
  const rows: Command[] = [];
  for (const g of visibleGroups(opts.isReadOnly)) {
    for (const item of g.items) {
      if (item.id === "about-page") {
        for (const t of item.tabs) {
          rows.push({
            kind: "tab",
            id: `tab-${t}`,
            label: ABOUT_TAB_LABELS[t] ?? t,
            group: item.label,
            icon: item.icon,
            tab: t,
          });
        }
      } else {
        rows.push({
          kind: "tab",
          id: `tab-${item.id}`,
          label: item.label,
          group: g.label,
          icon: item.icon,
          tab: item.tabs[0],
        });
      }
    }
  }
  const next = opts.theme === "dark" ? "light" : "dark";
  rows.push({
    kind: "theme",
    id: "theme",
    label: `Switch to ${next} theme`,
    group: "Actions",
    icon: next === "dark" ? LuMoon : LuSun,
  });
  if (opts.canSignOut) {
    rows.push({
      kind: "signout",
      id: "signout",
      label: "Sign out",
      group: "Actions",
      icon: LuLogOut,
    });
  }
  return rows;
}

/**
 * Rows whose label or group holds every word typed, in any order. Rows whose
 * label starts with the query come first; otherwise the menu's own order.
 */
export function filterCommands(rows: Command[], query: string): Command[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  const hits = rows.filter((r) => {
    const text = `${r.label} ${r.group}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const q = words.join(" ");
  return [
    ...hits.filter((r) => r.label.toLowerCase().startsWith(q)),
    ...hits.filter((r) => !r.label.toLowerCase().startsWith(q)),
  ];
}
