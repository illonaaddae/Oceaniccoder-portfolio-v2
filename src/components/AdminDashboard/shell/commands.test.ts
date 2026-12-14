import { describe, expect, it } from "vitest";
import { buildCommands, filterCommands } from "./commands";
import { PRIVATE_TABS } from "./nav";

const admin = buildCommands({ isReadOnly: false, theme: "light", canSignOut: true });

describe("buildCommands", () => {
  it("lists all 25 tabs, then the theme switch and Sign out", () => {
    const tabs = admin.filter((c) => c.kind === "tab");
    expect(tabs).toHaveLength(25);
    expect(admin.slice(-2).map((c) => c.label)).toEqual(["Switch to dark theme", "Sign out"]);
  });

  it("names the About page's tabs one by one under About page", () => {
    const about = admin.filter((c) => c.group === "About page").map((c) => c.label);
    expect(about).toEqual(["About", "Skills", "Certifications", "Education", "Journey"]);
  });

  it("offers the light theme in dark mode", () => {
    const dark = buildCommands({ isReadOnly: false, theme: "dark", canSignOut: false });
    expect(dark[dark.length - 1].label).toBe("Switch to light theme");
  });

  it("leaves private tabs and Sign out off the read-only dashboard", () => {
    const pub = buildCommands({ isReadOnly: true, theme: "light", canSignOut: false });
    const tabs = pub.flatMap((c) => (c.kind === "tab" ? [c.tab] : []));
    expect(tabs.some((t) => PRIVATE_TABS.includes(t))).toBe(false);
    expect(tabs).toContain("messages");
    expect(pub.some((c) => c.kind === "signout")).toBe(false);
  });
});

describe("filterCommands", () => {
  it("returns every row for an empty query", () => {
    expect(filterCommands(admin, "  ")).toEqual(admin);
  });

  it("matches every word in the label or group, in any order", () => {
    const labels = filterCommands(admin, "money pay").map((c) => c.label);
    expect(labels).toEqual(["Payments"]);
  });

  it("puts labels that start with the query first", () => {
    const labels = filterCommands(admin, "s").map((c) => c.label);
    expect(labels[0].toLowerCase().startsWith("s")).toBe(true);
    const firstNot = labels.findIndex((l) => !l.toLowerCase().startsWith("s"));
    expect(labels.slice(firstNot).every((l) => !l.toLowerCase().startsWith("s"))).toBe(true);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterCommands(admin, "zzz")).toEqual([]);
  });
});
