// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { settleMaintenancePayment } = await import("./settleMaintenance.js");
const { createFakeRepo, createFakeLocks } = await import("./fakes.js");

const NOW = "2027-01-25T10:00:00.000Z";

const plan = (over = {}) => ({
  id: "mp-1",
  seq: 1,
  planId: "care",
  name: "Care",
  period: "month",
  amountMinor: 40000,
  currency: "GHS",
  method: "card",
  status: "scheduled",
  startsOn: "2027-01-25",
  periodsPaid: 0,
  paidThrough: null,
  clientEmail: "kofi@example.com",
  card: null,
  cardAuth: null,
  ...over,
});

const quote = (over = {}) => ({
  id: "q1",
  quoteNumber: "Q-2026-0007",
  status: "accepted",
  currency: "GHS",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  maintenancePlan: plan(),
  ...over,
});

const row = (reference, over = {}) => ({
  id: `pay-${reference}`,
  kind: "maintenance",
  quoteId: "q1",
  quoteNumber: "Q-2026-0007",
  planRecordId: "mp-1",
  period: 1,
  invoiceNumber: "Q-2026-0007-M1-1",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  amountMinor: 40000,
  amount: 400,
  currency: "GHS",
  method: "card",
  status: "pending",
  paystackReference: reference,
  ...over,
});

const tx = (over = {}) => ({
  status: "success",
  domain: "test",
  id: 991,
  amount: 40000,
  currency: "GHS",
  channel: "card",
  paid_at: NOW,
  customer: { email: "kofi@example.com" },
  authorization: {
    authorization_code: "AUTH_abc123",
    signature: "SIG_xyz",
    reusable: true,
    brand: "visa",
    last4: "4081",
    exp_month: "12",
    exp_year: "2030",
  },
  ...over,
});

function setup({
  q = quote(),
  payments = [row("REF-1")],
  verify = () => tx(),
  secretKey = "sk_test_x",
} = {}) {
  const repo = createFakeRepo({ quotes: [q], payments });
  const notify = {
    planPaid: vi.fn().mockResolvedValue({ ok: true }),
    paymentProblem: vi.fn().mockResolvedValue({ ok: true }),
  };
  const deps = {
    repo,
    locks: createFakeLocks(),
    verify: vi.fn(async (ref) => verify(ref)),
    notify,
    now: () => NOW,
    secretKey,
  };
  const settle = (reference) => settleMaintenancePayment({ ...deps, reference });
  return { repo, notify, settle };
}

describe("settleMaintenancePayment", () => {
  it("activates the plan, saves a reusable card and sends the receipt", async () => {
    const t = setup();
    const r = await t.settle("REF-1");
    expect(r.state).toBe("success");
    const stored = (await t.repo.get("q1")).maintenancePlan;
    expect(stored).toMatchObject({
      status: "active",
      periodsPaid: 1,
      paidThrough: "2027-02-25",
      startedAt: NOW,
      method: "card",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
      cardAuth: { code: "AUTH_abc123", signature: "SIG_xyz", email: "kofi@example.com" },
    });
    expect(r.payment).toMatchObject({ status: "success", paystackId: "991", paidAt: NOW });
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
    const [, paidPlan, , opts] = t.notify.planPaid.mock.calls[0];
    expect(paidPlan.status).toBe("active");
    expect(opts).toEqual({ movedToInvoice: false });
    expect(JSON.stringify(r)).not.toContain("AUTH_abc123");
  });

  it("moves a card plan to invoices when the card can't be charged again", async () => {
    const t = setup({
      verify: () => tx({ authorization: { ...tx().authorization, reusable: false } }),
    });
    await t.settle("REF-1");
    const stored = (await t.repo.get("q1")).maintenancePlan;
    expect(stored).toMatchObject({ status: "active", method: "invoice", cardAuth: null });
    expect(stored.note).toBe("Card can't be charged again");
    expect(t.notify.planPaid.mock.calls[0][3]).toEqual({ movedToInvoice: true });
  });

  it("keeps no card for an invoice plan paid by card once", async () => {
    const q = quote({ maintenancePlan: plan({ method: "invoice" }) });
    const t = setup({ q });
    await t.settle("REF-1");
    const stored = (await t.repo.get("q1")).maintenancePlan;
    expect(stored).toMatchObject({ method: "invoice", cardAuth: null, card: null });
    expect(t.notify.planPaid.mock.calls[0][3]).toEqual({ movedToInvoice: false });
  });

  it("refuses an amount one minor unit short, in the quote's currency (USD)", async () => {
    const usdPlan = plan({ currency: "USD", amountMinor: 2000 });
    const q = quote({ currency: "USD", maintenancePlan: usdPlan });
    const t = setup({
      q,
      payments: [row("REF-1", { currency: "USD", amountMinor: 2000, amount: 20 })],
      verify: () => tx({ currency: "USD", amount: 1999 }),
    });
    const r = await t.settle("REF-1");
    expect(r.state).toBe("failed");
    expect(r.payment.note).toBe("underpaid");
    expect(t.notify.paymentProblem).toHaveBeenCalledTimes(1);
    expect((await t.repo.get("q1")).maintenancePlan.status).toBe("scheduled");
  });

  it("records a second payment for the same period as a duplicate and alerts the owner", async () => {
    const t = setup({ payments: [row("REF-1"), row("REF-2")] });
    expect((await t.settle("REF-1")).state).toBe("success");
    const second = await t.settle("REF-2");
    expect(second.state).toBe("duplicate");
    expect(t.notify.paymentProblem).toHaveBeenCalledWith(
      expect.objectContaining({ id: "q1" }),
      expect.objectContaining({ paystackReference: "REF-2" }),
      "duplicate",
    );
    expect((await t.repo.get("q1")).maintenancePlan.periodsPaid).toBe(1);
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("settles a reference once when the webhook and the page both ask", async () => {
    const t = setup();
    await t.settle("REF-1");
    const again = await t.settle("REF-1");
    expect(again.state).toBe("success");
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("fails a payment whose plan was replaced", async () => {
    const q = quote({ maintenancePlan: plan({ id: "mp-2" }) });
    const r = await setup({ q }).settle("REF-1");
    expect(r.state).toBe("failed");
    expect(r.payment.note).toBe("plan changed");
  });

  it("leaves a reference Paystack doesn't know yet pending, and ignores other kinds", async () => {
    const notFound = Object.assign(new Error("not found"), { status: 404 });
    const t = setup({
      verify: () => {
        throw notFound;
      },
    });
    expect((await t.settle("REF-1")).state).toBe("pending");
    const other = setup({ payments: [row("REF-Q", { kind: "quote" })] });
    expect((await other.settle("REF-Q")).state).toBe("unknown");
    expect((await other.settle("nope")).state).toBe("unknown");
  });

  it("refuses a payment for a plan the client cancelled, and alerts the owner to refund it", async () => {
    const q = quote({ maintenancePlan: plan({ status: "cancelled", cancelledAt: NOW }) });
    const t = setup({ q });
    const r = await t.settle("REF-1");
    expect(r.state).toBe("failed");
    expect(r.payment.note).toBe("plan cancelled");
    expect(t.notify.paymentProblem).toHaveBeenCalledWith(
      expect.objectContaining({ id: "q1" }),
      expect.objectContaining({ paystackReference: "REF-1" }),
      "plan cancelled",
    );
    const stored = (await t.repo.get("q1")).maintenancePlan;
    expect(stored).toMatchObject({ status: "cancelled", cardAuth: null });
  });

  it("activates the plan on the next try when the first activation write failed", async () => {
    const t = setup();
    const realUpdateWith = t.repo.updateWith.bind(t.repo);
    t.repo.updateWith = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("busy"), { code: 429 }));
    await expect(t.settle("REF-1")).rejects.toThrow("busy");
    expect((await t.repo.findPaymentByReference("REF-1")).status).toBe("success");
    t.repo.updateWith = realUpdateWith;
    const retry = await t.settle("REF-1");
    expect(retry.state).toBe("success");
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      status: "active",
      periodsPaid: 1,
      cardAuth: { code: "AUTH_abc123" },
    });
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
    await t.settle("REF-1");
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("refuses a test-mode payment on the live key", async () => {
    const t = setup({ secretKey: "sk_live_x" });
    const r = await t.settle("REF-1");
    expect(r).toMatchObject({ state: "failed", payment: { note: "mode-mismatch" } });
    expect(t.notify.paymentProblem.mock.calls[0][2]).toBe("mode-mismatch");
    expect((await t.repo.get("q1")).maintenancePlan.status).toBe("scheduled");
  });

  it("refuses the right amount in the wrong currency, and an overpayment", async () => {
    const usd = setup({ verify: () => tx({ currency: "USD" }) });
    expect((await usd.settle("REF-1")).payment.note).toBe("currency-mismatch");
    const over = setup({ verify: () => tx({ amount: 40001 }) });
    expect((await over.settle("REF-1")).payment.note).toBe("overpaid");
    expect((await over.repo.get("q1")).maintenancePlan.periodsPaid).toBe(0);
  });

  it("records one of two payments for the same period settling at once", async () => {
    const t = setup({ payments: [row("REF-1"), row("REF-2")] });
    const results = await Promise.all([t.settle("REF-1"), t.settle("REF-2")]);
    expect(results.map((r) => r.state).sort()).toEqual(["duplicate", "success"]);
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
    expect((await t.repo.get("q1")).maintenancePlan.periodsPaid).toBe(1);
  });

  it("ends the reminders when an overdue period is paid", async () => {
    const q = quote({
      maintenancePlan: plan({
        status: "overdue",
        periodsPaid: 1,
        paidThrough: "2027-02-25",
        method: "invoice",
        dunning: { period: 2, since: "2027-02-26", reminders: 1 },
      }),
    });
    const t = setup({ q, payments: [row("REF-2", { period: 2 })] });
    await t.settle("REF-2");
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      status: "active",
      periodsPaid: 2,
      paidThrough: "2027-03-25",
      dunning: null,
    });
  });

  it("keeps a card plan on card when a missed period is paid by Mobile Money", async () => {
    const saved = { code: "AUTH_old", signature: "S", email: "kofi@example.com" };
    const q = quote({
      maintenancePlan: plan({
        status: "overdue",
        periodsPaid: 1,
        paidThrough: "2027-02-25",
        card: { brand: "visa", last4: "1111", expMonth: "01", expYear: "2027" },
        cardAuth: saved,
      }),
    });
    const t = setup({
      q,
      payments: [row("REF-2", { period: 2, method: "momo" })],
      verify: () => tx({ channel: "mobile_money", authorization: { reusable: false } }),
    });
    await t.settle("REF-2");
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      method: "card",
      cardAuth: saved,
      status: "active",
    });
    expect(t.notify.planPaid.mock.calls[0][3]).toEqual({ movedToInvoice: false });
  });

  it("keeps the saved card when a later period is paid with a card that can't be reused", async () => {
    const saved = { code: "AUTH_old", signature: "S", email: "kofi@example.com" };
    const q = quote({
      maintenancePlan: plan({
        status: "overdue",
        periodsPaid: 1,
        paidThrough: "2027-02-25",
        cardAuth: saved,
      }),
    });
    const t = setup({
      q,
      payments: [row("REF-2", { period: 2 })],
      verify: () => tx({ authorization: { ...tx().authorization, reusable: false } }),
    });
    await t.settle("REF-2");
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      method: "card",
      cardAuth: saved,
    });
  });

  it("keeps a paid period when the client cancelled while its charge was pending", async () => {
    const q = quote({
      maintenancePlan: plan({
        status: "active",
        periodsPaid: 1,
        paidThrough: "2027-02-25",
        cancelAt: "2027-02-25",
      }),
    });
    const t = setup({ q, payments: [row("mnt-mp-1-2", { period: 2 })] });
    await t.settle("mnt-mp-1-2");
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      periodsPaid: 2,
      paidThrough: "2027-03-25",
      cancelAt: "2027-03-25",
    });
  });

  it("alerts the owner, with no receipt, when the plan stopped while the payment was being recorded", async () => {
    const t = setup();
    const real = t.repo.updateWith.bind(t.repo);
    let raced = false;
    t.repo.updateWith = vi.fn(async (id, decide) => {
      if (!raced) {
        raced = true;
        decide(await t.repo.get(id));
        await real(id, (q) => ({ maintenancePlan: { ...q.maintenancePlan, status: "stopped" } }));
      }
      return real(id, decide);
    });
    await t.settle("REF-1");
    expect(t.notify.planPaid).not.toHaveBeenCalled();
    expect(t.notify.paymentProblem.mock.calls[0][2]).toBe("plan cancelled");
  });
});
