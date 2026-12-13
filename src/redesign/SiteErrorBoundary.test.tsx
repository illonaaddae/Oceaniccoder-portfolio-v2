import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SiteErrorBoundary from "./SiteErrorBoundary";

function Boom({ fail }: { fail: boolean }) {
  if (fail) throw new Error("render failed");
  return <p>Page content</p>;
}

describe("SiteErrorBoundary", () => {
  let reload: ReturnType<typeof vi.fn>;
  const original = window.location;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, reload },
    });
  });
  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: original });
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders the page when nothing fails", () => {
    render(
      <SiteErrorBoundary resetKey="/">
        <Boom fail={false} />
      </SiteErrorBoundary>,
    );
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("swaps a failed page for a small panel in the site's look, with a Reload button", () => {
    render(
      <SiteErrorBoundary resetKey="/">
        <Boom fail />
      </SiteErrorBoundary>,
    );
    const panel = document.querySelector(".rd");
    expect(panel).toHaveAttribute("data-niche", "code");
    expect(panel).toHaveAttribute("data-mode", "light");
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Something went wrong");
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("follows the visitor's saved theme", () => {
    localStorage.setItem("oc-rd-theme", "dark");
    render(
      <SiteErrorBoundary resetKey="/">
        <Boom fail />
      </SiteErrorBoundary>,
    );
    expect(document.querySelector(".rd")).toHaveAttribute("data-mode", "dark");
  });

  it("tries the page again after the address changes", () => {
    const { rerender } = render(
      <SiteErrorBoundary resetKey="/about">
        <Boom fail />
      </SiteErrorBoundary>,
    );
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    rerender(
      <SiteErrorBoundary resetKey="/blog">
        <Boom fail={false} />
      </SiteErrorBoundary>,
    );
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("moves focus to the panel's heading, so the failure is announced", () => {
    render(
      <SiteErrorBoundary resetKey="/">
        <Boom fail />
      </SiteErrorBoundary>,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(heading).toHaveFocus();
  });

  it("moves focus to the heading when a page that was working fails", () => {
    const { rerender } = render(
      <SiteErrorBoundary resetKey="/">
        <Boom fail={false} />
      </SiteErrorBoundary>,
    );
    rerender(
      <SiteErrorBoundary resetKey="/">
        <Boom fail />
      </SiteErrorBoundary>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });
});
