import { fireEvent, render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
/* global MediaQueryList */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookPage from "./BookPage";

const dayButtons = () =>
  screen
    .getAllByRole("button")
    .filter((b) => b.classList.contains("bk-day") && !b.hasAttribute("disabled"));

describe("BookPage calendar keyboard", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: false,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ busy: [] }), { status: 200 })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const renderPage = () =>
    render(
      <HelmetProvider>
        <MemoryRouter>
          <BookPage />
        </MemoryRouter>
      </HelmetProvider>,
    );

  it("gives the days one Tab stop", () => {
    renderPage();
    const days = dayButtons();
    expect(days.length).toBeGreaterThan(1);
    expect(days.filter((d) => d.tabIndex === 0)).toHaveLength(1);
  });

  it("moves between open days with the arrow keys", () => {
    renderPage();
    const start = dayButtons().find((d) => d.tabIndex === 0)!;
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowRight" });
    const next = dayButtons()[dayButtons().indexOf(start) + 1];
    expect(document.activeElement).toBe(next);
    expect(next.tabIndex).toBe(0);
    expect(start.tabIndex).toBe(-1);
    fireEvent.keyDown(next, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(start);
  });
});
