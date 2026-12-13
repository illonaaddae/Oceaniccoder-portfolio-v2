import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const checkStagePayment = vi.fn();
const fetchClientQuote = vi.fn();
vi.mock("@/services/api/quotes", async () => {
  const actual =
    await vi.importActual<typeof import("@/services/api/quotes")>("@/services/api/quotes");
  return {
    ...actual,
    checkStagePayment: (...a: unknown[]) => checkStagePayment(...a),
    fetchClientQuote: (...a: unknown[]) => fetchClientQuote(...a),
  };
});

import PaidPage from "./PaidPage";
import type { ClientQuote } from "@/types/quote";

const paidQuote = {
  quoteNumber: "Q-2026-0001",
  status: "accepted",
  currency: "GHS",
  title: "Store",
  clientName: "Kofi Mensah",
  clientCompany: "",
  totalMinor: 1000000,
  stages: [
    {
      id: "deposit",
      label: "Deposit",
      percent: 60,
      index: 0,
      amountMinor: 600000,
      state: "paid",
      paidAt: "2026-12-11T10:00:00Z",
      invoiceNumber: "Q-2026-0001-INV-1",
      receiptPath: "/receipt/R1?s=x",
    },
    {
      id: "balance",
      label: "Balance",
      percent: 40,
      index: 1,
      amountMinor: 400000,
      state: "later",
      paidAt: null,
      invoiceNumber: "Q-2026-0001-INV-2",
      receiptPath: null,
    },
  ],
  summary: { paidMinor: 600000, balanceMinor: 400000, complete: false },
} as unknown as ClientQuote;

const renderAt = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/q/tok/paid?reference=R1"]}>
        <Routes>
          <Route path="/q/:token/paid" element={<PaidPage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  checkStagePayment.mockReset();
  fetchClientQuote.mockReset();
  fetchClientQuote.mockRejectedValue(new Error("offline"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("PaidPage", () => {
  it("shows paid with a receipt link", async () => {
    checkStagePayment.mockResolvedValue({ state: "paid", receiptPath: "/receipt/R1?s=x" });
    renderAt();
    expect(
      await screen.findByRole("heading", { level: 1, name: /payment received/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /receipt/i })).toHaveAttribute(
      "href",
      "/receipt/R1?s=x",
    );
  });

  it("pending keeps polling until Paystack confirms", async () => {
    checkStagePayment
      .mockResolvedValueOnce({ state: "pending", receiptPath: null })
      .mockResolvedValue({ state: "paid", receiptPath: "/receipt/R1?s=x" });
    renderAt();
    expect(await screen.findByText(/confirming/i)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: /payment received/i }),
    ).toBeInTheDocument();
  });

  it("shows failure with a way back", async () => {
    checkStagePayment.mockResolvedValue({ state: "failed", receiptPath: null });
    renderAt();
    expect(await screen.findByText(/didn't go through/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to your quote/i })).toHaveAttribute(
      "href",
      "/q/tok",
    );
  });

  it("without a reference it does not poll and says so", async () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/q/tok/paid"]}>
          <Routes>
            <Route path="/q/:token/paid" element={<PaidPage />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>,
    );
    expect(await screen.findByText(/couldn't find that payment/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to your quote/i })).toHaveAttribute(
      "href",
      "/q/tok",
    );
    expect(checkStagePayment).not.toHaveBeenCalled();
  });

  it("pending past five minutes shows the still-waiting copy, never failure", async () => {
    checkStagePayment.mockResolvedValue({ state: "pending", receiptPath: null });
    renderAt();
    expect(await screen.findByText(/confirming/i)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 10000);
    });
    expect(await screen.findByText(/still waiting for paystack/i)).toBeInTheDocument();
    expect(screen.queryByText(/didn't go through/i)).not.toBeInTheDocument();
  });

  it("on a browser with no unlock, still shows paid and offers to open the quote", async () => {
    checkStagePayment
      .mockResolvedValueOnce({ state: "pending", receiptPath: null })
      .mockResolvedValue({ state: "paid", receiptPath: null });
    renderAt();
    expect(await screen.findByText(/confirming/i)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: /payment received/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/emailed your receipt/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open your quote" })).toHaveAttribute("href", "/q/tok");
    expect(screen.queryByRole("link", { name: /receipt/i })).toBeNull();
    expect(checkStagePayment).toHaveBeenCalledTimes(2);
  });

  it("prints the paid bill from the quote, matched to this payment", async () => {
    checkStagePayment.mockResolvedValue({ state: "paid", receiptPath: "/receipt/R1?s=x" });
    fetchClientQuote.mockResolvedValue({ quote: paidQuote });
    renderAt();
    expect(await screen.findByRole("heading", { name: "You paid" })).toBeInTheDocument();
    expect(fetchClientQuote).toHaveBeenCalledWith("tok", { preview: true });
    expect(screen.getByText(/stage 1 of 2/i)).toBeInTheDocument();
    expect(screen.getByText(/next · we.ll email you a payment link/i)).toBeInTheDocument();
    expect(screen.getByText("Left to pay").nextElementSibling).toHaveTextContent("GHS 4,000.00");
    expect(screen.getByRole("link", { name: /view receipt/i })).toHaveAttribute(
      "href",
      "/receipt/R1?s=x",
    );
  });

  it("waits for the quote before showing paid, so the bill prints once", async () => {
    checkStagePayment.mockResolvedValue({ state: "paid", receiptPath: "/receipt/R1?s=x" });
    let answer: (v: { quote: ClientQuote }) => void = () => {};
    fetchClientQuote.mockReturnValue(new Promise((r) => (answer = r)));
    renderAt();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/confirming/i);
    await act(async () => answer({ quote: paidQuote }));
    expect(await screen.findByRole("heading", { name: "You paid" })).toBeInTheDocument();
  });

  it("a second payment for a paid stage says it will be refunded", async () => {
    checkStagePayment.mockResolvedValue({ state: "duplicate", receiptPath: null });
    renderAt();
    expect(
      await screen.findByRole("heading", { level: 1, name: /already paid/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/will refund it/i)).toBeInTheDocument();
  });

  it("never asks for the quote on a browser with no unlock", async () => {
    checkStagePayment.mockResolvedValue({ state: "paid", receiptPath: null });
    renderAt();
    expect(
      await screen.findByRole("heading", { level: 1, name: /payment received/i }),
    ).toBeInTheDocument();
    expect(fetchClientQuote).not.toHaveBeenCalled();
  });
});
