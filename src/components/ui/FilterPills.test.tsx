import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterPills } from "./FilterPills";

const TABS = [
  { key: "a", label: "A" },
  { key: "b", label: "B" },
];

function stubScroll() {
  // jsdom has no scrollIntoView; give the spy one to wrap.
  Element.prototype.scrollIntoView ??= () => {};
  const scrolled = vi.fn();
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(scrolled);
  return scrolled;
}

describe("FilterPills", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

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
    const scrolled = stubScroll();
    const { container, rerender } = render(
      <FilterPills tabs={TABS} active="a" onChange={vi.fn()} theme="dark" className="mb-6" />,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect((container.firstElementChild as HTMLElement).className).toBe(
      "flex flex-wrap gap-2 sm:gap-3 mb-6",
    );
    for (const b of screen.getAllByRole("button"))
      expect(b.className).not.toMatch(/\b(min-h-11|shrink-0|whitespace-nowrap)\b/);
    rerender(
      <FilterPills tabs={TABS} active="b" onChange={vi.fn()} theme="dark" className="mb-6" />,
    );
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("as a labelled nav, keeps to one scrolling row on phones with 44px pills", () => {
    render(
      <FilterPills
        tabs={TABS}
        active="a"
        onChange={vi.fn()}
        theme="light"
        navLabel="Views"
        className="mb-6"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Views" });
    expect(nav).toHaveClass("mb-6");
    const row = nav.firstElementChild as HTMLElement;
    expect(row).not.toHaveClass("mb-6");
    for (const c of [
      "flex-nowrap",
      "overflow-x-auto",
      "scroll-px-4",
      "sm:flex-wrap",
      "sm:overflow-visible",
    ])
      expect(row).toHaveClass(c);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toHaveClass("min-h-11");
      expect(b).toHaveClass("shrink-0");
    }
  });

  it("doesn't scroll when it first appears, even under StrictMode", () => {
    const scrolled = stubScroll();
    render(
      <StrictMode>
        <FilterPills tabs={TABS} active="a" onChange={vi.fn()} theme="light" navLabel="Views" />
      </StrictMode>,
    );
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("scrolls the chosen pill into view, without animation when motion is reduced", () => {
    const scrolled = stubScroll();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q }));
    const { rerender } = render(
      <FilterPills tabs={TABS} active="a" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    rerender(
      <FilterPills tabs={TABS} active="b" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.contexts[0]).toBe(screen.getByRole("button", { name: "B" }));
    expect(scrolled).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
      behavior: "auto",
    });
  });

  it("scrolls smoothly when motion isn't reduced, and still scrolls without matchMedia", () => {
    const scrolled = stubScroll();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
    const { rerender } = render(
      <FilterPills tabs={TABS} active="a" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    rerender(
      <FilterPills tabs={TABS} active="b" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    expect(scrolled).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: "smooth" }));
    vi.stubGlobal("matchMedia", undefined);
    rerender(
      <FilterPills tabs={TABS} active="a" onChange={vi.fn()} theme="light" navLabel="Views" />,
    );
    expect(scrolled).toHaveBeenCalledTimes(2);
  });
});
