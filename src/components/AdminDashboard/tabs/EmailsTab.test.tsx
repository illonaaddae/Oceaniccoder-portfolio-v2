import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EmailPreviewList, EmailPreviewMail } from "@/services/api/quotes";

type Response = EmailPreviewList & EmailPreviewMail;

const LIST: EmailPreviewList = {
  from: "invoices@send.oceaniccoder.dev",
  templates: [
    {
      id: "quoteSent",
      group: "clients",
      name: "Quote ready",
      when: "You send a quote",
      subject: "Your quote",
    },
    {
      id: "paymentReceipt",
      group: "clients",
      name: "Stage receipt",
      when: "A quote payment is confirmed",
      subject: "Your receipt",
    },
    {
      id: "webhookFailed",
      group: "admin",
      name: "Webhook not processed",
      when: "A Paystack webhook can't be processed",
      subject: "Action needed",
    },
  ],
};

const defaultFetch = async (name?: string): Promise<Response> =>
  name ? { subject: `Subject ${name}`, html: "<p>hi</p>", text: `text ${name}` } : LIST;
let fetchImpl: (name?: string) => Promise<Response> = defaultFetch;
const fetchEmailPreview = vi.fn((name?: string) => fetchImpl(name));
let sendImpl: (name: string) => Promise<{ sent: boolean; to: string }> = async () => ({
  sent: true,
  to: "admin@oceaniccoder.dev",
});
const sendTestEmail = vi.fn((n: string) => sendImpl(n));
vi.mock("@/services/api/quotes", () => ({
  fetchEmailPreview: (n?: string) => fetchEmailPreview(n),
  sendTestEmail: (n: string) => sendTestEmail(n),
}));

import EmailsTab, { ICONS, withAppearance } from "./EmailsTab";
import { DashContext, type DashActions } from "../shell/DashContext";
import emailCatalog from "../../../../api/shared/email/catalog.js";

const { CATALOG } = emailCatalog as { CATALOG: { id: string }[] };

const row = (name: RegExp) => screen.findByRole("button", { name });

let dash: DashActions;
function renderTab(theme = "dark") {
  dash = { toast: { success: vi.fn(), error: vi.fn() }, refreshWaiting: vi.fn() };
  return render(
    <DashContext.Provider value={dash}>
      <EmailsTab theme={theme} />
    </DashContext.Provider>,
  );
}

describe("EmailsTab", () => {
  beforeEach(() => {
    fetchImpl = defaultFetch;
    sendImpl = async () => ({ sent: true, to: "admin@oceaniccoder.dev" });
    sendTestEmail.mockClear();
    try {
      localStorage.clear();
    } catch {
      /* storage unavailable */
    }
  });

  it("groups emails by audience with counts, names and triggers", async () => {
    renderTab();
    const clients = await screen.findByRole("region", { name: /to clients/i });
    expect(within(clients).getByText("Quote ready")).toBeInTheDocument();
    expect(within(clients).getByText("You send a quote")).toBeInTheDocument();
    expect(within(clients).getByText("2")).toBeInTheDocument();
    const admin = screen.getByRole("region", { name: /to you/i });
    expect(within(admin).getByText("Webhook not processed")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Emails" })).toBeInTheDocument();
  });

  it("shows one audience at a time, and remembers it", async () => {
    const { unmount } = renderTab();
    await screen.findByText("Webhook not processed");
    const show = screen.getByRole("group", { name: "Show emails" });
    expect(within(show).getByRole("button", { name: /^All\s*3$/ })).toBeInTheDocument();
    await userEvent.click(within(show).getByRole("button", { name: /^To you\s*1$/ }));
    expect(screen.queryByText("Quote ready")).toBeNull();
    expect(screen.getByText("Webhook not processed")).toBeInTheDocument();
    unmount();
    renderTab();
    await screen.findByText("Webhook not processed");
    expect(screen.queryByText("Quote ready")).toBeNull();
  });

  it("finds an email by name, trigger or subject", async () => {
    renderTab();
    await screen.findByText("Webhook not processed");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search emails" }), "paystack");
    expect(screen.getByText("Webhook not processed")).toBeInTheDocument();
    expect(screen.queryByText("Quote ready")).toBeNull();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Search emails" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search emails" }), "zzz");
    expect(screen.getByText("No emails match your search.")).toBeInTheDocument();
  });

  it("previews the selected email with its sender and sends a test", async () => {
    renderTab();
    expect(await screen.findByText("Subject quoteSent")).toBeInTheDocument();
    expect(screen.getByText(/OceanicCoder <invoices@send.oceaniccoder.dev>/)).toBeInTheDocument();
    await userEvent.click(await row(/stage receipt/i));
    expect(await screen.findByText("Subject paymentReceipt")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /stage receipt/i })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: /send me a test/i }));
    await waitFor(() => expect(sendTestEmail).toHaveBeenCalledWith("paymentReceipt"));
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith(
        "Sent to admin@oceaniccoder.dev. Check your inbox.",
      ),
    );
  });

  it("renders the preview in a sandboxed iframe and switches to mobile width", async () => {
    renderTab();
    const frame = await screen.findByTitle("Preview: Quote ready");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("<p>hi</p>");
    await userEvent.click(screen.getByRole("button", { name: /mobile width/i }));
    expect(screen.getByRole("button", { name: /mobile width/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTitle("Preview: Quote ready")).toHaveAttribute("data-width", "mobile");
  });

  it("previews the email as a dark mail app would show it", async () => {
    fetchImpl = async (name?: string) =>
      name
        ? {
            subject: "s",
            html: "<style>@media (prefers-color-scheme:dark){body{background:#000}}</style>",
            text: "t",
          }
        : LIST;
    renderTab("light");
    await screen.findByTitle("Preview: Quote ready");
    const frame = () => screen.getByTitle("Preview: Quote ready");
    expect(frame().getAttribute("srcdoc")).toContain("@media not all");
    await userEvent.click(screen.getByRole("button", { name: /dark mail app/i }));
    expect(screen.getByRole("button", { name: /dark mail app/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(frame().getAttribute("srcdoc")).toContain("@media all");
  });

  it("gives every email in the catalog its own icon", () => {
    expect(CATALOG.length).toBeGreaterThan(0);
    expect(CATALOG.map((e) => e.id).filter((id) => !ICONS[id])).toEqual([]);
  });

  it("forces the email's dark styles on or off whatever the OS is set to", () => {
    const html = "<style>@media (prefers-color-scheme:dark){body{background:#000}}</style>";
    expect(withAppearance(html, "dark")).toContain("@media all{body");
    expect(withAppearance(html, "light")).toContain("@media not all{body");
  });

  it("scales the desktop preview down to fit a narrow pane, but not the mobile one", async () => {
    let report: (width: number) => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
          report = (width) => cb([{ contentRect: { width } }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      renderTab();
      const frame = await screen.findByTitle("Preview: Quote ready");
      act(() => report(320));
      expect(frame.style.transform).toBe("scale(0.5)");
      expect(frame.style.width).toBe("640px");
      // Scaled down, the frame is twice as tall so the visible box stays full,
      // and the wrapper clips what the transform leaves outside it.
      expect(frame.style.height).toBe("200%");
      expect(frame.parentElement).toHaveAttribute("data-fit");
      act(() => report(800));
      expect(frame.style.transform).toBe("");
      act(() => report(320));
      await userEvent.click(screen.getByRole("button", { name: /mobile width/i }));
      expect(screen.getByTitle("Preview: Quote ready").style.transform).toBe("");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the plain-text version in a region the keyboard can scroll", async () => {
    renderTab();
    await screen.findByText("Subject quoteSent");
    await userEvent.click(screen.getByRole("button", { name: /plain text/i }));
    const region = screen.getByRole("region", { name: "Plain text of Quote ready" });
    expect(region).toHaveTextContent("text quoteSent");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("Showing the plain text.")).toBeInTheDocument();
  });

  it("announces a picked email's preview once it loads, not the first one", async () => {
    renderTab();
    await screen.findByText("Subject quoteSent");
    expect(screen.queryByText(/Preview loaded/)).toBeNull();
    await userEvent.click(await row(/stage receipt/i));
    expect(await screen.findByText("Preview loaded: Subject paymentReceipt")).toBeInTheDocument();
  });

  it("ignores a stale preview that resolves after a newer selection", async () => {
    let resolveA: (v: Response) => void = () => {};
    fetchImpl = (name) => {
      if (!name) return Promise.resolve(LIST);
      if (name === "quoteSent") return new Promise<Response>((res) => (resolveA = res));
      return Promise.resolve({ subject: "Subject B", html: "<p>b</p>", text: "b" });
    };
    renderTab();
    await userEvent.click(await row(/stage receipt/i));
    expect(await screen.findByText("Subject B")).toBeInTheDocument();
    resolveA({ subject: "Subject A", html: "<p>a</p>", text: "a" });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText("Subject B")).toBeInTheDocument();
    expect(screen.queryByText("Subject A")).not.toBeInTheDocument();
  });

  it("shows an alert when the list fails to load", async () => {
    // A thenable that rejects: a vi.fn returning a real rejected promise fails the run.
    fetchImpl = () =>
      ({
        then: () => Promise.reject(new Error("boom list")),
      }) as unknown as Promise<Response>;
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent("boom list");
    expect(screen.getByText("No emails found.")).toBeInTheDocument();
  });

  it("ignores Send while a test is sending, and keeps focus on the button", async () => {
    let finish: (v: { sent: boolean; to: string }) => void = () => {};
    sendImpl = () => new Promise((res) => (finish = res));
    renderTab();
    await screen.findByText("Subject quoteSent");
    await userEvent.click(screen.getByRole("button", { name: /send me a test/i }));
    const btn = await screen.findByRole("button", { name: /sending/i });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toHaveFocus();
    await userEvent.click(btn);
    expect(sendTestEmail).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Sending a test email…")).toBeInTheDocument();
    finish({ sent: true, to: "x@y.z" });
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Sent to x@y.z. Check your inbox."),
    );
  });
});
