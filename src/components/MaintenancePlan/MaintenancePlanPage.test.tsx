import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import type { ClientPlan, PlanPage } from "@/services/api/maintenancePlan";
import { QuoteApiError } from "@/services/api/quotes";

const svc = vi.hoisted(() => ({
  fetchPlanPage: vi.fn(),
  choosePlan: vi.fn(),
  payPlan: vi.fn(),
  cancelPlan: vi.fn(),
  checkPlanPayment: vi.fn(),
  switchPlanMethod: vi.fn(),
}));
vi.mock("@/services/api/maintenancePlan", () => svc);
const checkout = vi.hoisted(() => ({ openPaystack: vi.fn() }));
vi.mock("@/components/Quote/paystackCheckout", () => checkout);
vi.mock("@/services/api/access", () => ({
  planAccessTarget: () => ({
    kind: "quote",
    key: "q1",
    status: vi.fn().mockResolvedValue({ locked: true, canUnlock: true, maskedEmail: "k•••@x.com" }),
    send: vi.fn(),
    verify: vi.fn(),
    claim: vi.fn(),
  }),
}));

const { default: MaintenancePlanPage } = await import("./MaintenancePlanPage");

const page = (over: Partial<PlanPage> = {}): PlanPage => ({
  quoteNumber: "Q-2026-0007",
  title: "Store",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  currency: "GHS",
  plans: [
    { id: "care", name: "Care", monthlyMinor: 40000, yearlyMinor: 440000, includes: "Updates" },
    { id: "plus", name: "Care Plus", monthlyMinor: 90000, yearlyMinor: null, includes: "" },
  ],
  freeEndsAt: "2027-01-19T10:00:00.000Z",
  startsOn: "2027-01-19",
  plan: null,
  payable: false,
  dueOn: null,
  savedCard: false,
  stopsOn: null,
  switchConsent: null,
  chargePending: false,
  billing: "on",
  consentTexts: {
    care: {
      month: "Charge GHS 400.00 to this card every month until I cancel.",
      year: "Charge GHS 4,400.00 to this card every year until I cancel.",
    },
    plus: { month: "Charge GHS 900.00 to this card every month until I cancel.", year: null },
  },
  ...over,
});

const plan = (over: Partial<ClientPlan> = {}): ClientPlan => ({
  id: "mp-1",
  seq: 1,
  planId: "care",
  name: "Care",
  period: "month",
  amountMinor: 40000,
  currency: "GHS",
  method: "card",
  status: "scheduled",
  startsOn: "2027-01-19",
  periodsPaid: 0,
  paidThrough: null,
  consent: null,
  card: null,
  cancelAt: null,
  cancelledAt: null,
  startedAt: null,
  note: null,
  createdAt: "2027-01-10T09:00:00.000Z",
  ...over,
});

const open = (search = "?s=sig") =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/plan/q1${search}`]}>
        <Routes>
          <Route path="/plan/:quoteId" element={<MaintenancePlanPage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );

beforeEach(() => {
  for (const fn of Object.values(svc)) fn.mockReset();
  checkout.openPaystack.mockReset();
});

/**
 * Each update is said twice: on screen beside what it's about, and in the
 * polite live line screen readers hear.
 */
async function expectSaid(text: string) {
  await waitFor(() =>
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(text),
  );
  expect(screen.getAllByText(text)).toHaveLength(2);
}

describe("MaintenancePlanPage", () => {
  it("offers each plan, and yearly only where the plan has it", async () => {
    svc.fetchPlanPage.mockResolvedValue(page());
    open();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Choose a maintenance plan",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /Care Plus/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Yearly/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Care Plus/ }));
    expect(screen.queryByRole("radio", { name: /Yearly/ })).toBeNull();
    expect(svc.fetchPlanPage).toHaveBeenCalledWith({ id: "q1", s: "sig" }, { admin: false });
  });

  it("asks for the consent box before a card plan starts, in the server's words", async () => {
    svc.fetchPlanPage.mockResolvedValue(page());
    open();
    const box = await screen.findByRole("checkbox", {
      name: "Charge GHS 400.00 to this card every month until I cancel.",
    });
    expect(box).not.toBeChecked();
    expect(screen.getByRole("link", { name: "Plan terms" })).toHaveAttribute(
      "href",
      "/maintenance-terms",
    );
    await userEvent.click(screen.getByRole("button", { name: "Start plan" }));
    expect(
      await screen.findByText("Tick the box to agree to automatic charges."),
    ).toBeInTheDocument();
    expect(svc.choosePlan).not.toHaveBeenCalled();
    expect(box).toHaveFocus();
  });

  it("starts the chosen plan and shows the start date", async () => {
    svc.fetchPlanPage.mockResolvedValueOnce(page()).mockResolvedValueOnce(page({ plan: plan() }));
    svc.choosePlan.mockResolvedValue({ plan: plan(), payable: false });
    open();
    await userEvent.click(await screen.findByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Start plan" }));
    expect(svc.choosePlan).toHaveBeenCalledWith(
      { id: "q1", s: "sig" },
      { planId: "care", period: "month", method: "card", email: "kofi@example.com", consent: true },
    );
    expect(
      await screen.findByText(
        "Your plan starts on 19 Jan 2027. I'll email you that day to pay your first month.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a scheduled plan's start date with no pay button", async () => {
    svc.fetchPlanPage.mockResolvedValue(page({ plan: plan() }));
    open();
    expect(
      await screen.findByText(
        "Your plan starts on 19 Jan 2027. I'll email you that day to pay your first month.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pay GHS/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel plan" })).toBeInTheDocument();
  });

  it("pays a card plan's first period through Paystack", async () => {
    svc.fetchPlanPage.mockResolvedValue(
      page({ plan: plan({ startsOn: "2027-01-25" }), payable: true }),
    );
    const started = { accessCode: "AC1", authorizationUrl: "https://x", reference: "R1" };
    svc.payPlan.mockResolvedValue(started);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay GHS 400.00 now" }));
    expect(svc.payPlan).toHaveBeenCalledWith({ id: "q1", s: "sig" }, { email: "kofi@example.com" });
    await waitFor(() => expect(checkout.openPaystack).toHaveBeenCalled());
    expect(checkout.openPaystack.mock.calls[0][0]).toEqual(started);
  });

  it("checks a payment on return and announces it", async () => {
    svc.fetchPlanPage.mockResolvedValue(page({ plan: plan(), payable: true }));
    svc.checkPlanPayment.mockResolvedValue({ state: "paid" });
    open("?s=sig&reference=R1");
    await expectSaid("Payment received. Your plan is active.");
    // The slip prints, as on the pay page, and focus goes to the heading.
    expect(document.querySelector(".pay-bill")).toHaveAttribute("data-state", "paid");
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 1, name: "Your maintenance plan" }),
      ).toHaveFocus(),
    );
    expect(svc.checkPlanPayment).toHaveBeenCalledWith({ id: "q1", s: "sig" }, "R1");
  });

  it("shows an active plan with its card and next date, and cancels after a confirm", async () => {
    const active = plan({
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
    });
    svc.fetchPlanPage
      .mockResolvedValueOnce(page({ plan: active, savedCard: true }))
      .mockResolvedValueOnce(page({ plan: { ...active, cancelAt: "2027-02-19" } }));
    svc.cancelPlan.mockResolvedValue({ plan: { ...active, cancelAt: "2027-02-19" } });
    open();
    expect(
      await screen.findByText("Your card ending 4081 will be charged GHS 400.00 on 19 Feb 2027."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
    expect(svc.cancelPlan).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Yes, cancel" }));
    expect(svc.cancelPlan).toHaveBeenCalledWith({ id: "q1", s: "sig" });
    expect(
      await screen.findByText("Cancelled. Your plan runs until 19 Feb 2027, with no more charges."),
    ).toBeInTheDocument();
  });

  it("shows the code screen when the quote is locked", async () => {
    svc.fetchPlanPage.mockRejectedValue(
      new QuoteApiError("Enter the code", 401, undefined, undefined, { locked: true }),
    );
    open();
    expect(await screen.findByRole("button", { name: /Send a code/ })).toBeInTheDocument();
  });

  it("says billing is paused and offers no new plan while it is off", async () => {
    svc.fetchPlanPage.mockResolvedValue(page({ billing: "off" }));
    open();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Plan sign-ups and payments are paused right now. Please check back later.",
    );
    expect(screen.queryByRole("button", { name: "Start plan" })).toBeNull();
  });

  it("shows an inactive link", async () => {
    svc.fetchPlanPage.mockRejectedValue(
      new QuoteApiError("This link is no longer active.", 404, undefined, true),
    );
    open();
    expect(
      await screen.findByRole("heading", { name: "This link is no longer active" }),
    ).toBeInTheDocument();
  });

  it("doesn't offer to pay again while a payment is being checked", async () => {
    svc.fetchPlanPage.mockResolvedValue(
      page({ plan: plan({ startsOn: "2027-01-10" }), payable: true }),
    );
    svc.checkPlanPayment.mockReturnValue(new Promise(() => undefined));
    open("?s=sig&reference=R1");
    await expectSaid("Checking your payment…");
    // aria-disabled, not disabled, so focus stays on it: a press does nothing.
    const pay = screen.getByRole("button", { name: "Pay GHS 400.00 now" });
    expect(pay).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(pay);
    expect(svc.payPlan).not.toHaveBeenCalled();
  });

  it("stops checking after 5 minutes and says the payment hasn't shown yet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      svc.fetchPlanPage.mockResolvedValue(page({ plan: plan(), payable: true }));
      svc.checkPlanPayment.mockResolvedValue({ state: "pending" });
      open("?s=sig&reference=R1");
      await expectSaid("Checking your payment…");
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
      await expectSaid(
        "We haven't seen the payment yet. If you were charged, it will show here within a few minutes.",
      );
      const calls = svc.checkPlanPayment.mock.calls.length;
      expect(calls).toBe(75);
      await vi.advanceTimersByTimeAsync(60 * 1000);
      expect(svc.checkPlanPayment.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves focus to the heading once a plan starts", async () => {
    svc.fetchPlanPage.mockResolvedValueOnce(page()).mockResolvedValueOnce(page({ plan: plan() }));
    svc.choosePlan.mockResolvedValue({ plan: plan(), payable: false });
    open();
    await userEvent.click(await screen.findByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Start plan" }));
    const h1 = await screen.findByRole("heading", { level: 1, name: "Your maintenance plan" });
    await waitFor(() => expect(h1).toHaveFocus());
  });

  it("keeps focus in the cancel confirm and returns it on Keep plan", async () => {
    svc.fetchPlanPage.mockResolvedValue(page({ plan: plan() }));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    expect(screen.getByRole("button", { name: "Yes, cancel" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Keep plan" }));
    expect(screen.getByRole("button", { name: "Cancel plan" })).toHaveFocus();
  });

  it("announces the consent error as an alert", async () => {
    svc.fetchPlanPage.mockResolvedValue(page());
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Start plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tick the box to agree to automatic charges.",
    );
  });

  it("shows an overdue card plan's stop date and lets it pay by Mobile Money", async () => {
    const overdue = plan({
      status: "overdue",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
    });
    svc.fetchPlanPage.mockResolvedValue(
      page({
        plan: overdue,
        payable: true,
        savedCard: true,
        dueOn: "2027-02-19",
        stopsOn: "2027-02-27",
      }),
    );
    svc.payPlan.mockResolvedValue({ accessCode: "AC", authorizationUrl: "u", reference: "R" });
    open();
    expect(await screen.findByText(/is overdue/)).toHaveTextContent("27 Feb 2027");
    await userEvent.click(screen.getByRole("radio", { name: /^Mobile Money/ }));
    // No network chosen yet: Pay is aria-disabled and a press does nothing.
    const pay = screen.getByRole("button", { name: "Pay GHS 400.00" });
    expect(pay).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(pay);
    expect(svc.payPlan).not.toHaveBeenCalled();
  });

  it("asks an invoice plan to pay its next period once it is due", async () => {
    const invoice = plan({
      method: "invoice",
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
    });
    svc.fetchPlanPage.mockResolvedValue(
      page({ plan: invoice, payable: true, dueOn: "2027-02-19" }),
    );
    open();
    expect(await screen.findByText("Your next month is due on 19 Feb 2027.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay GHS 400.00" })).toBeInTheDocument();
  });

  it("switches a card plan to invoices after a confirm", async () => {
    const active = plan({
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
    });
    svc.fetchPlanPage.mockResolvedValue(page({ plan: active, savedCard: true }));
    svc.switchPlanMethod.mockResolvedValue({ plan: { ...active, method: "invoice", card: null } });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by invoice instead" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, switch to invoices" }));
    expect(svc.switchPlanMethod).toHaveBeenCalledWith(
      { id: "q1", s: "sig" },
      { method: "invoice" },
    );
  });

  it("needs the consent box to switch an invoice plan to card", async () => {
    const invoice = plan({
      method: "invoice",
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
    });
    const words = "Charge GHS 400.00 to this card every month until I cancel.";
    svc.fetchPlanPage.mockResolvedValue(page({ plan: invoice, switchConsent: words }));
    svc.switchPlanMethod.mockResolvedValue({ plan: { ...invoice, method: "card" } });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by card automatically" }));
    await userEvent.click(screen.getByRole("button", { name: "Switch to card" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tick the box");
    expect(svc.switchPlanMethod).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("checkbox", { name: words }));
    await userEvent.click(screen.getByRole("button", { name: "Switch to card" }));
    expect(svc.switchPlanMethod).toHaveBeenCalledWith(
      { id: "q1", s: "sig" },
      { method: "card", consent: true },
    );
  });

  it("offers a new plan after one stopped", async () => {
    svc.fetchPlanPage.mockResolvedValue(page({ plan: plan({ status: "stopped" }) }));
    open();
    expect(
      await screen.findByText(
        "Your previous plan stopped because a payment wasn't made. You can choose a plan again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start plan" })).toBeInTheDocument();
  });

  it("announces a switch, closes the confirm, and asks for the box again next time", async () => {
    const invoice = plan({
      method: "invoice",
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
    });
    const asCard = { ...invoice, method: "card" as const };
    const words = "Charge GHS 400.00 to this card every month until I cancel.";
    svc.fetchPlanPage
      .mockResolvedValueOnce(page({ plan: invoice, switchConsent: words }))
      .mockResolvedValueOnce(page({ plan: asCard }));
    svc.switchPlanMethod.mockResolvedValue({ plan: asCard });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by card automatically" }));
    await userEvent.click(screen.getByRole("checkbox", { name: words }));
    await userEvent.click(screen.getByRole("button", { name: "Switch to card" }));
    await expectSaid(
      "Done. Pay your next payment by card on this page. Paystack then charges that card automatically each time.",
    );
    expect(screen.queryByRole("button", { name: "Yes, switch to invoices" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pay by invoice instead" })).toBeInTheDocument();
  });

  it("forgets the tick when the switch is closed, and links the plan terms", async () => {
    const invoice = plan({
      method: "invoice",
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
    });
    const words = "Charge GHS 400.00 to this card every month until I cancel.";
    svc.fetchPlanPage.mockResolvedValue(page({ plan: invoice, switchConsent: words }));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by card automatically" }));
    expect(
      screen.getByRole("group", { name: /Switch to automatic card payments/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan terms" })).toHaveAttribute(
      "href",
      "/maintenance-terms",
    );
    await userEvent.click(screen.getByRole("checkbox", { name: words }));
    await userEvent.click(screen.getByRole("button", { name: "Keep as it is" }));
    await userEvent.click(screen.getByRole("button", { name: "Pay by card automatically" }));
    expect(screen.getByRole("checkbox", { name: words })).not.toBeChecked();
  });

  it("moves focus to the error when a switch fails", async () => {
    const active = plan({ status: "active", periodsPaid: 1, paidThrough: "2027-02-19" });
    svc.fetchPlanPage.mockResolvedValue(page({ plan: active, savedCard: true }));
    svc.switchPlanMethod.mockRejectedValue(new Error("Something went wrong."));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by invoice instead" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, switch to invoices" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong.");
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it("says when the card charge is still being processed", async () => {
    const active = plan({
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-19",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
    });
    svc.fetchPlanPage.mockResolvedValue(
      page({ plan: active, savedCard: true, chargePending: true }),
    );
    open();
    expect(
      await screen.findByText(
        "Your card ending 4081 is being charged GHS 400.00. This can take up to a day.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay by invoice instead" })).toBeNull();
  });
});
