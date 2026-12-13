import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
/* global MediaQueryList */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookPage from "./BookPage";

const widget = vi.hoisted<{ token: string | null }>(() => ({ token: null }));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ ref: vi.fn(), token: widget.token, error: null, reset: vi.fn() }),
}));
vi.mock("../services/api/bookings", () => ({
  getBookedTimesForDate: async () => new Set<string>(),
}));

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

  it("leaves focus alone on first load, so Tab still reaches the skip link", () => {
    // Strict Mode runs effects twice on mount, as the site does in development.
    render(
      <StrictMode>
        <HelmetProvider>
          <MemoryRouter>
            <BookPage />
          </MemoryRouter>
        </HelmetProvider>
      </StrictMode>,
    );
    expect(document.activeElement).toBe(document.body);
  });

  it("moves focus to the heading when the step changes", () => {
    renderPage();
    fireEvent.click(dayButtons()[0]);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });
});

describe("BookPage details step", () => {
  let booking: Promise<Response>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    widget.token = "tok";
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
    booking = new Promise<Response>(() => {});
    fetchMock = vi.fn(async (url: string) =>
      String(url).includes("create-booking")
        ? booking
        : new Response(JSON.stringify({ available: {} }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    widget.token = null;
    vi.unstubAllGlobals();
  });

  async function toDetails() {
    const view = render(
      <HelmetProvider>
        <MemoryRouter>
          <BookPage />
        </MemoryRouter>
      </HelmetProvider>,
    );
    fireEvent.click(dayButtons()[0]);
    fireEvent.click(screen.getByRole("button", { name: /Discovery Call/ }));
    const slot = await waitFor(() => {
      const found = screen
        .getAllByRole("button")
        .find((b) => b.classList.contains("bk-slot") && !b.hasAttribute("disabled"));
      if (!found) throw new Error("no open slot yet");
      return found;
    });
    fireEvent.click(slot);
    fireEvent.click(screen.getByRole("button", { name: /^Continue with/ }));
    return view;
  }

  it("names the progress as a group with the step it is on", async () => {
    await toDetails();
    expect(screen.getByRole("group", { name: "Step 3 of 3" })).toHaveClass("bk-progress");
  });

  it("on submit with errors, focuses the first invalid field; errors sit outside the labels, linked by aria-describedby", async () => {
    const { container } = await toDetails();
    fireEvent.click(screen.getByRole("button", { name: /Confirm booking/ }));
    const name = screen.getByRole("textbox", { name: "Name" });
    const email = screen.getByRole("textbox", { name: "Email" });
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter your name.");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription("Enter a valid email address.");
    for (const label of container.querySelectorAll("label")) {
      expect(label.querySelector(".bk-field-error")).toBeNull();
    }
    expect(container.querySelectorAll("label[aria-label]")).toHaveLength(0);
    expect(screen.getByRole("textbox", { name: /Phone/ })).toBeInTheDocument();

    fireEvent.change(name, { target: { value: "Ada Lovelace" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm booking/ }));
    expect(email).toHaveFocus();
  });

  it("while saving, Confirm stays focusable (aria-disabled) and a second press sends nothing", async () => {
    await toDetails();
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Ada Lovelace" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), {
      target: { value: "ada@example.com" },
    });
    const confirm = screen.getByRole("button", { name: /Confirm booking/ });
    confirm.focus();
    await act(async () => {
      fireEvent.click(confirm);
    });
    const saving = screen.getByRole("button", { name: /Saving your booking/ });
    expect(saving).toHaveAttribute("aria-disabled", "true");
    expect(saving).not.toBeDisabled();
    expect(saving).toHaveFocus();
    await act(async () => {
      fireEvent.click(saving);
    });
    const sends = fetchMock.mock.calls.filter(([url]) => String(url).includes("create-booking"));
    expect(sends).toHaveLength(1);
  });

  it("before the spam check finishes, Confirm is aria-disabled but not disabled", async () => {
    widget.token = null;
    await toDetails();
    const confirm = screen.getByRole("button", { name: /Confirm booking/ });
    expect(confirm).toHaveAttribute("aria-disabled", "true");
    expect(confirm).not.toBeDisabled();
  });
});
