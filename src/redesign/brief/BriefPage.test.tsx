import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveDraft } from "../../utils/formDraft";
import { INITIAL_BRIEF, type BriefForm } from "./briefModel";

const createInquiry = vi.hoisted(() => vi.fn());
const reset = vi.hoisted(() => vi.fn());
const widget = vi.hoisted<{ token: string | null; error: string | null }>(() => ({
  token: "tok",
  error: null,
}));

vi.mock("../../services/api/inquiries", () => ({ createInquiry }));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ ref: vi.fn(), token: widget.token, error: widget.error, reset }),
}));

const { default: BriefPage } = await import("../BriefPage");

const FILLED: BriefForm = {
  ...INITIAL_BRIEF,
  projectType: "Web Application",
  description: "A booking tool for a small clinic with deposits.",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

function page() {
  return (
    <HelmetProvider>
      <MemoryRouter initialEntries={["/new/code/brief"]}>
        <BriefPage niche="code" />
      </MemoryRouter>
    </HelmetProvider>
  );
}

/** Opens the page on the last step, with every required answer filled in. */
function renderAtSend() {
  saveDraft("brief-draft", 2, { form: FILLED, step: 7 }, Date.now());
  const view = render(page());
  fireEvent.click(screen.getByRole("checkbox"));
  return view;
}

describe("BriefPage sending", () => {
  beforeEach(() => {
    sessionStorage.clear();
    createInquiry.mockReset().mockResolvedValue({ $id: "1" });
    reset.mockReset();
    widget.token = "tok";
    widget.error = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the brief with the spam check token", async () => {
    renderAtSend();
    fireEvent.click(screen.getByRole("button", { name: /send brief/i }));
    await screen.findByRole("heading", { name: /sent\. thanks, ada/i });
    expect(createInquiry).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ada@example.com" }),
      "tok",
    );
  });

  // The check only starts on the last screen, so a quick Send can beat it.
  it("waits for the spam check instead of failing, then sends", async () => {
    widget.token = null;
    const view = renderAtSend();
    fireEvent.click(screen.getByRole("button", { name: /send brief/i }));

    expect(createInquiry).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /sending/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    widget.token = "late";
    view.rerender(page());

    await screen.findByRole("heading", { name: /sent\. thanks, ada/i });
    expect(createInquiry).toHaveBeenCalledTimes(1);
    expect(createInquiry).toHaveBeenCalledWith(expect.anything(), "late");
  });

  it("gives up with a clear message if the spam check never finishes", async () => {
    vi.useFakeTimers();
    widget.token = null;
    renderAtSend();
    fireEvent.click(screen.getByRole("button", { name: /send brief/i }));

    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });

    expect(createInquiry).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/wasn.t sent/i);
    expect(screen.getByRole("button", { name: /send brief/i })).toBeEnabled();
  });

  it("doesn't wait when the spam check has already failed", async () => {
    widget.token = null;
    widget.error = "The spam check failed. Please reload the page and try again.";
    renderAtSend();
    fireEvent.click(screen.getByRole("button", { name: /send brief/i }));

    await waitFor(() =>
      expect(
        screen.getAllByRole("alert").some((a) => /wasn.t sent/i.test(a.textContent ?? "")),
      ).toBe(true),
    );
    expect(createInquiry).not.toHaveBeenCalled();
  });

  it("moves focus to the message when a send fails", async () => {
    createInquiry.mockRejectedValueOnce(
      new Error("POST /api/submit/project_inquiries failed (500)"),
    );
    renderAtSend();
    fireEvent.click(screen.getByRole("button", { name: /send brief/i }));

    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(alert).toHaveFocus());
    expect(alert).toHaveTextContent(/wasn.t sent/i);
    expect(alert).not.toHaveTextContent(/POST|500/);
  });

  it("keeps focus on Send while it waits", () => {
    widget.token = null;
    renderAtSend();
    const button = screen.getByRole("button", { name: /send brief/i });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: /sending/i })).toHaveFocus();
  });
});
