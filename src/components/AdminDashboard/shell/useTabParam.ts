import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { TabType } from "../SidebarParts/types";
import { PRIVATE_TABS, isTabType } from "./nav";
import { hasLeaveGuard, mayLeave } from "./leaveGuard";

/**
 * The search string that opens a tab, keeping any other params. Overview is
 * the plain address, so it drops `tab`.
 */
export function tabSearch(current: URLSearchParams | string, tab: TabType): string {
  const p = new URLSearchParams(current);
  if (tab === "overview") p.delete("tab");
  else p.set("tab", tab);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * The open tab, kept in the address (?tab=quotes) so a reload, Back and a
 * shared link all land on the same tab. Overview is the plain address.
 */
export function useTabParam(isReadOnly: boolean): [TabType, (tab: TabType) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: TabType =
    isTabType(raw) && !(isReadOnly && PRIVATE_TABS.includes(raw)) ? raw : "overview";

  const setTab = useCallback(
    (next: TabType) => {
      const go = () => setParams((prev) => new URLSearchParams(tabSearch(prev, next)));
      if (next === tab || !hasLeaveGuard()) return go();
      // A tab with unsaved work asks first (leaveGuard.ts).
      void mayLeave().then((ok) => {
        if (ok) go();
      });
    },
    [setParams, tab],
  );

  return [tab, setTab];
}
