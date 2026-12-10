import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FilterPills } from "./FilterPills";

describe("FilterPills", () => {
  it("says which pill is selected, not only by colour", async () => {
    const onChange = vi.fn();
    render(
      <FilterPills
        tabs={[
          { key: "all", label: "All" },
          { key: "paid", label: "Paid", count: 3 },
        ]}
        active="all"
        onChange={onChange}
        theme="light"
      />,
    );
    expect(screen.getByRole("button", { name: "All", pressed: true })).toBeInTheDocument();
    const paid = screen.getByRole("button", { name: /^Paid/, pressed: false });
    await userEvent.click(paid);
    expect(onChange).toHaveBeenCalledWith("paid");
  });

  it("leaves other tabs' pills as they were when no nav label is given", () => {
    render(
      <FilterPills
        tabs={[{ key: "all", label: "All" }]}
        active="all"
        onChange={vi.fn()}
        theme="dark"
      />,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" }).className).not.toMatch(/\bmin-h-11\b/);
  });

  it("as a labelled nav, keeps to one scrolling row on phones with 44px pills", () => {
    render(
      <FilterPills
        tabs={[
          { key: "a", label: "A" },
          { key: "b", label: "B" },
        ]}
        active="a"
        onChange={vi.fn()}
        theme="light"
        navLabel="Views"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Views" });
    const row = nav.firstElementChild as HTMLElement;
    expect(row.className).toMatch(/\bflex-nowrap\b/);
    expect(row.className).toMatch(/\boverflow-x-auto\b/);
    expect(row.className).toMatch(/\bsm:flex-wrap\b/);
    for (const b of screen.getAllByRole("button")) expect(b.className).toMatch(/\bmin-h-11\b/);
    for (const b of screen.getAllByRole("button")) expect(b.className).toMatch(/\bshrink-0\b/);
  });

  it("scrolls the chosen pill into view, without animation when motion is reduced", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q }));
    const tabs = [
      { key: "a", label: "A" },
      { key: "b", label: "B" },
    ];
    const { rerender } = render(
      <FilterPills tabs={tabs} active="a" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    scrolled.mockClear();
    rerender(
      <FilterPills tabs={tabs} active="b" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.contexts[0]).toBe(screen.getByRole("button", { name: "B" }));
    expect(scrolled).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
      behavior: "auto",
    });
    vi.unstubAllGlobals();
  });
});
