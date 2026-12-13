import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import type { ClientQuote } from "@/types/quote";

const fetchClientQuote = vi.fn();
const fetchQuoteAccess = vi.fn();
const sendQuoteCode = vi.fn();
vi.mock("@/services/api/quotes", async () => {
  const actual =
    await vi.importActual<typeof import("@/services/api/quotes")>("@/services/api/quotes");
  return {
    ...actual,
    fetchClientQuote: (...a: unknown[]) => fetchClientQuote(...a),
    fetchQuoteAccess: (...a: unknown[]) => fetchQuoteAccess(...a),
    sendQuoteCode: (...a: unknown[]) => sendQuoteCode(...a),
  };
});

import StageInvoicePage from "./StageInvoicePage";
import { QuoteApiError } from "@/services/api/quotes";

const locked = () =>
  new QuoteApiError("Enter the code we email you to open this quote.", 401, undefined, undefined, {
    locked: true,
  });

const quote = {
  quoteNumber: "Q-2026-0001",
  status: "accepted",
  currency: "GHS",
  title: "Store",
  clientName: "Kofi Mensah",
  clientCompany: "",
  stages: [
    {
      id: "deposit",
      label: "Deposit",
      percent: 60,
      index: 0,
      amountMinor: 600000,
      state: "due",
      dueAt: "2026-10-02T00:00:00Z",
      dueBy: "2026-10-09T00:00:00Z",
      overdue: false,
      invoiceNumber: "Q-2026-0001-INV-1",
      receiptPath: null,
    },
  ],
} as unknown as ClientQuote;

const renderAt = (path: string) =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/q/:token/invoice/:stageId" element={<StageInvoicePage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  fetchQuoteAccess.mockResolvedValue({ locked: true, maskedEmail: "k•••••@e•••••.com" });
  sendQuoteCode.mockResolvedValue({
    challenge: "v1.c.s",
    maskedEmail: "k•••••@e•••••.com",
    expiresInSeconds: 600,
    retryAfterSeconds: 90,
  });
});

describe("StageInvoicePage", () => {
  it("shows the code screen, not the invoice, when the quote is locked", async () => {
    fetchClientQuote.mockRejectedValue(locked());
    renderAt("/q/tokI1/invoice/deposit");
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
    await waitFor(() => expect(sendQuoteCode).toHaveBeenCalledWith("tokI1"));
    expect(screen.queryByText("Q-2026-0001-INV-1")).toBeNull();
  });

  it("keeps the admin preview on its pay and back links, and emails no code", async () => {
    fetchClientQuote.mockResolvedValue({ quote });
    renderAt("/q/tokI2/invoice/deposit?preview=admin");
    expect(await screen.findByRole("link", { name: "Pay now" })).toHaveAttribute(
      "href",
      "/q/tokI2/pay/deposit?preview=admin",
    );
    expect(screen.getByRole("link", { name: /back to quote/i })).toHaveAttribute(
      "href",
      "/q/tokI2?preview=admin",
    );
    expect(fetchClientQuote).toHaveBeenCalledWith("tokI2", { preview: true, admin: true });
    expect(sendQuoteCode).not.toHaveBeenCalled();
  });

  it("admin preview without a session shows no code screen", async () => {
    fetchClientQuote.mockRejectedValue(locked());
    renderAt("/q/tokI3/invoice/deposit?preview=admin");
    expect(await screen.findByText(/preview needs your dashboard session/i)).toBeInTheDocument();
    expect(fetchQuoteAccess).not.toHaveBeenCalled();
  });
  it.each([
    ["/q/tokR1/invoice/deposit", "/receipt/R1?s=x"],
    ["/q/tokR2/invoice/deposit?preview=admin", "/receipt/R1?s=x&preview=admin"],
  ])("links %s to the receipt at %s", async (path, href) => {
    const paid = { ...quote.stages[0], state: "paid", receiptPath: "/receipt/R1?s=x" };
    fetchClientQuote.mockResolvedValue({ quote: { ...quote, stages: [paid] } });
    renderAt(path);
    expect(await screen.findByRole("link", { name: "Receipt" })).toHaveAttribute("href", href);
  });
});

describe("StageInvoicePage document", () => {
  it("shows the invoice as the paper slip: one h1, the amount due and every fact", async () => {
    fetchClientQuote.mockResolvedValue({ quote });
    renderAt("/q/tokD1/invoice/deposit");
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Invoice");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const slip = screen.getByRole("article", { name: "Amount due" });
    expect(slip).toHaveAttribute("data-status", "due");
    for (const text of [
      "Kofi Mensah",
      "OceanicCoder",
      "Deposit (60%) for Store",
      "Quote Q-2026-0001",
    ])
      expect(slip).toHaveTextContent(text);
    expect(slip).toHaveTextContent("GHS 6,000.00");
    expect(screen.getByText(/Invoice · Q-2026-0001-INV-1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /print or save pdf/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Receipt" })).toBeNull();
  });

  it("stamps an overdue invoice and keeps Pay now", async () => {
    fetchClientQuote.mockResolvedValue({
      quote: { ...quote, stages: [{ ...quote.stages[0], overdue: true }] },
    });
    renderAt("/q/tokD2/invoice/deposit");
    const slip = await screen.findByRole("article", { name: "Amount due" });
    expect(slip).toHaveAttribute("data-status", "overdue");
    expect(screen.getByRole("link", { name: "Pay now" })).toBeInTheDocument();
  });

  it("a paid invoice says Amount paid and offers no Pay now", async () => {
    const paid = {
      ...quote.stages[0],
      state: "paid",
      paidAt: "2026-10-05T00:00:00Z",
      receiptPath: "/receipt/R1?s=x",
    };
    fetchClientQuote.mockResolvedValue({ quote: { ...quote, stages: [paid] } });
    renderAt("/q/tokD3/invoice/deposit");
    const slip = await screen.findByRole("article", { name: "Amount paid" });
    expect(slip).toHaveAttribute("data-status", "paid");
    expect(screen.queryByRole("link", { name: "Pay now" })).toBeNull();
  });
});
