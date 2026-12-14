import { describe, expect, it } from "vitest";
import {
  ABOUT_PAGE_TABS,
  NAV_GROUPS,
  PRIVATE_TABS,
  groupOf,
  isTabType,
  itemFor,
  visibleGroups,
} from "./nav";
import { allTabs } from "../SidebarParts/tabs";

describe("dashboard navigation", () => {
  it("has the six agreed groups, in order", () => {
    expect(NAV_GROUPS.map((g) => g.label)).toEqual([
      "Today",
      "Clients and money",
      "Site",
      "About page",
      "Me",
      "System",
    ]);
  });

  it("lists 21 items, with the five About tabs folded into one", () => {
    const items = NAV_GROUPS.flatMap((g) => g.items);
    expect(items).toHaveLength(21);
    expect(items.find((i) => i.id === "about-page")?.tabs).toEqual(ABOUT_PAGE_TABS);
  });

  it("still reaches every tab the dashboard has", () => {
    const reachable = NAV_GROUPS.flatMap((g) => g.items.flatMap((i) => i.tabs));
    expect(new Set(reachable)).toEqual(new Set(allTabs.map((t) => t.id)));
  });

  it("follows the order of work in Clients and money", () => {
    const money = NAV_GROUPS.find((g) => g.id === "clients")!;
    expect(money.items.map((i) => i.label)).toEqual([
      "Client work",
      "Quotes",
      "Invoices",
      "Payments",
      "Maintenance",
      "Emails",
      "Money report",
    ]);
  });

  it("puts Traffic with the site it measures, and the money report with the money", () => {
    expect(groupOf("traffic").id).toBe("site");
    expect(groupOf("analytics").id).toBe("clients");
  });

  it("finds the item and group for a tab inside About page", () => {
    expect(itemFor("skills").id).toBe("about-page");
    expect(groupOf("journey").id).toBe("about");
  });

  it("hides private tabs, and groups left empty, on the read-only page", () => {
    const groups = visibleGroups(true);
    const tabs = groups.flatMap((g) => g.items.flatMap((i) => i.tabs));
    for (const t of PRIVATE_TABS) expect(tabs).not.toContain(t);
    expect(groups.map((g) => g.id)).toEqual(["today", "site", "about"]);
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
  });

  it("shows everything when signed in", () => {
    expect(visibleGroups(false)).toEqual(NAV_GROUPS);
  });

  it("recognises tab ids from the URL", () => {
    expect(isTabType("quotes")).toBe(true);
    expect(isTabType("about-page")).toBe(false);
    expect(isTabType("nope")).toBe(false);
    expect(isTabType(null)).toBe(false);
  });
});
