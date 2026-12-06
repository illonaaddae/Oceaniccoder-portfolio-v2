// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { runBilling } = await import("./billingRun.js");
const { createFakeRepo, createFakeLocks } = await import("./fakes.js");

const plan = (over = {}) => ({
  id: "mp-1",
  seq: 1,
  planId: "care",
  name: "Care",
  period: "month",
  amountMinor: 40000,
  currency: "GHS",
  method: "card",
  status: "active",
  startsOn: "2027-01-10",
  periodsPaid: 1,
  paidThrough: "2027-02-10",
  clientEmail: "kofi@example.com",
  card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
  cardAuth: { code: "AUTH_abc", signature: "SIG", email: "kofi@example.com" },
  cancelAt: null,
  cancelledAt: null,
  dunning: null,
  invoicedPeriod: null,
  ...over,
});
const quote = (p, over = {}) => ({
  id: "q1",
  quoteNumber: "Q-2026-0007",
  status: "accepted",
  currency: "GHS",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  maintenancePlan: p,
  ...over,
});
const tx = (over = {}) => ({
  status: "success",
  domain: "test",
  id: 77,
  amount: 40000,
  currency: "GHS",
  channel: "card",
  paid_at: "2027-02-10T08:00:01.000Z",
  customer: { email: "kofi@example.com" },
  authorization: {
    authorization_code: "AUTH_abc",
    signature: "SIG",
    reusable: true,
    brand: "visa",
    last4: "4081",
    exp_month: "12",
    exp_year: "2030",
  },
  ...over,
});

function setup({ quotes, payments = [], today = "2027-02-10", charge, verify } = {}) {
  const repo = createFakeRepo({ quotes, payments });
  const notify = {
    planFirstPay: vi.fn().mockResolvedValue({ ok: true }),
    planInvoice: vi.fn().mockResolvedValue({ ok: true }),
    planReminder: vi.fn().mockResolvedValue({ ok: true }),
    planMissed: vi.fn().mockResolvedValue({ ok: true }),
    planStopped: vi.fn().mockResolvedValue({ ok: true }),
    planPaid: vi.fn().mockResolvedValue({ ok: true }),
    paymentProblem: vi.fn().mockResolvedValue({ ok: true }),
  };
  const charges = [];
  const deps = {
    repo,
    locks: createFakeLocks(),
    notify,
    now: () => new Date(`${today}T08:00:00.000Z`),
    secretKey: "sk_test_x",
    verify: vi.fn(async (ref) => (verify ? verify(ref) : tx())),
    charge: vi.fn(async (req) => {
      charges.push(req);
      return charge ? charge(req) : tx();
    }),
    log: vi.fn(),
  };
  const run = (over = {}) => runBilling({ ...deps, ...over });
  const stored = async (id = "q1") => (await repo.get(id)).maintenancePlan;
  return { repo, notify, deps, charges, run, stored };
}

describe("runBilling: card renewals", () => {
  it("charges the saved card once with the fixed reference and sends the receipt", async () => {
    const t = setup({ quotes: [quote(plan())] });
    const r = await t.run();
    expect(t.charges).toHaveLength(1);
    expect(t.charges[0]).toMatchObject({
      authorizationCode: "AUTH_abc",
      email: "kofi@example.com",
      amountMinor: 40000,
      currency: "GHS",
      reference: "mnt-mp-1-2",
      metadata: { kind: "maintenance", planRecordId: "mp-1", period: 2 },
    });
    expect(await t.stored()).toMatchObject({
      status: "active",
      periodsPaid: 2,
      paidThrough: "2027-03-10",
    });
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ checked: 1, failed: 0, more: false });

    await t.run();
    expect(t.charges).toHaveLength(1);
  });

  it("never charges twice when two runs start at once", async () => {
    const t = setup({ quotes: [quote(plan())] });
    await Promise.all([t.run(), t.run()]);
    expect(t.charges).toHaveLength(1);
    expect((await t.stored()).periodsPaid).toBe(2);
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("marks a declined card missed: the plan is overdue and the client and owner hear", async () => {
    const declined = tx({ status: "failed", gateway_response: "Declined" });
    const t = setup({ quotes: [quote(plan())], charge: () => declined, verify: () => declined });
    await t.run();
    expect(await t.stored()).toMatchObject({
      status: "overdue",
      periodsPaid: 1,
      dunning: { period: 2, since: "2027-02-10", reminders: 0 },
    });
    expect(t.notify.planMissed).toHaveBeenCalledTimes(1);
    expect(t.notify.planMissed.mock.calls[0][2]).toEqual({ reason: "declined" });
    expect((await t.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("failed");
    await t.run();
    expect(t.charges).toHaveLength(1);
    expect(t.notify.planMissed).toHaveBeenCalledTimes(1);
  });

  it("doesn't charge an expired card and sends the missed email straight away", async () => {
    const card = { brand: "visa", last4: "4081", expMonth: "01", expYear: "2027" };
    const t = setup({ quotes: [quote(plan({ card }))] });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect((await t.stored()).status).toBe("overdue");
    expect(t.notify.planMissed.mock.calls[0][2]).toEqual({ reason: "expired" });
  });

  it("checks a pending charge again on the next run", async () => {
    let state = "pending";
    const t = setup({
      quotes: [quote(plan())],
      charge: () => tx({ status: "pending" }),
      verify: () => tx({ status: state }),
    });
    await t.run();
    expect((await t.stored()).periodsPaid).toBe(1);
    expect(t.notify.planMissed).not.toHaveBeenCalled();
    state = "success";
    await t.run();
    expect(t.charges).toHaveLength(1);
    expect((await t.stored()).periodsPaid).toBe(2);
  });

  it("calls a charge Paystack never received missed a day later", async () => {
    const notFound = Object.assign(new Error("Transaction reference not found"), { status: 404 });
    const t = setup({
      quotes: [quote(plan())],
      payments: [
        {
          id: "pay-auto",
          kind: "maintenance",
          quoteId: "q1",
          quoteNumber: "Q-2026-0007",
          planRecordId: "mp-1",
          period: 2,
          amountMinor: 40000,
          currency: "GHS",
          method: "card",
          status: "pending",
          paystackReference: "mnt-mp-1-2",
          createdAt: "2027-02-09T07:00:00.000Z",
        },
      ],
      verify: () => {
        throw notFound;
      },
    });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect((await t.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("failed");
    expect((await t.stored()).status).toBe("overdue");
  });

  it("marks a card Paystack refuses to charge missed, and leaves a network error for tomorrow", async () => {
    const refused = Object.assign(new Error("Invalid authorization"), { status: 400 });
    const t = setup({
      quotes: [quote(plan())],
      charge: () => {
        throw refused;
      },
    });
    await t.run();
    expect((await t.stored()).status).toBe("overdue");

    const down = Object.assign(new Error("fetch failed"), {});
    const u = setup({
      quotes: [quote(plan())],
      charge: () => {
        throw down;
      },
      verify: () => {
        throw Object.assign(new Error("nf"), { status: 404 });
      },
    });
    const r = await u.run();
    expect((await u.stored()).status).toBe("active");
    expect((await u.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("pending");
    expect(r.failed).toBe(0);
  });
});

describe("runBilling: invoices, reminders and stops", () => {
  const invoicePlan = (over = {}) =>
    plan({ method: "invoice", card: null, cardAuth: null, ...over });

  it("emails the invoice 3 days before it is due, once", async () => {
    const t = setup({ quotes: [quote(invoicePlan())], today: "2027-02-07" });
    await t.run();
    await t.run();
    expect(t.notify.planInvoice).toHaveBeenCalledTimes(1);
    expect((await t.stored()).invoicedPeriod).toBe(2);
  });

  it("marks an unpaid invoice missed the day after, reminds on days 3 and 6, stops on day 7", async () => {
    const t = setup({ quotes: [quote(invoicePlan({ invoicedPeriod: 2 }))], today: "2027-02-11" });
    await t.run();
    expect((await t.stored()).status).toBe("overdue");
    expect(t.notify.planMissed.mock.calls[0][2]).toEqual({ reason: "unpaid" });
    for (const [day, reminders] of [
      ["2027-02-14", 1],
      ["2027-02-17", 2],
    ]) {
      await t.run({ now: () => new Date(`${day}T08:00:00Z`) });
      expect((await t.stored()).dunning.reminders).toBe(reminders);
    }
    expect(t.notify.planReminder).toHaveBeenCalledTimes(2);
    await t.run({ now: () => new Date("2027-02-18T08:00:00Z") });
    expect(await t.stored()).toMatchObject({ status: "stopped", stoppedAt: expect.any(String) });
    expect(t.notify.planStopped).toHaveBeenCalledTimes(1);
  });

  it("sends the first-payment email on the start date and stops an unpaid first period on day 7", async () => {
    const first = plan({
      status: "scheduled",
      periodsPaid: 0,
      paidThrough: null,
      card: null,
      cardAuth: null,
    });
    const t = setup({ quotes: [quote(first)], today: "2027-01-10" });
    await t.run();
    expect(t.notify.planFirstPay).toHaveBeenCalledTimes(1);
    expect((await t.stored()).dunning).toEqual({ period: 1, since: "2027-01-10", reminders: 0 });
    await t.run();
    expect(t.notify.planFirstPay).toHaveBeenCalledTimes(1);
    await t.run({ now: () => new Date("2027-01-17T08:00:00Z") });
    expect((await t.stored()).status).toBe("stopped");
  });

  it("forgets the saved card when it stops a plan", async () => {
    const t = setup({
      quotes: [
        quote(
          plan({ status: "overdue", dunning: { period: 2, since: "2027-02-10", reminders: 2 } }),
        ),
      ],
      today: "2027-02-17",
    });
    await t.run();
    expect(await t.stored()).toMatchObject({ status: "stopped", cardAuth: null });
  });

  it("ends a cancelled plan on its cancel date without charging", async () => {
    const t = setup({ quotes: [quote(plan({ cancelAt: "2027-02-10", cardAuth: null }))] });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect(await t.stored()).toMatchObject({
      status: "cancelled",
      cancelledAt: expect.any(String),
    });
  });
});

describe("runBilling: the run itself", () => {
  it("keeps going when one plan throws, and counts it", async () => {
    const t = setup({
      quotes: [
        quote(plan(), { id: "q1" }),
        quote(plan({ id: "mp-2" }), { id: "q2", quoteNumber: "Q-2026-0008" }),
      ],
    });
    const realGet = t.repo.findPaymentByReference.bind(t.repo);
    t.repo.findPaymentByReference = vi.fn(async (ref) => {
      if (ref === "mnt-mp-2-2") throw new Error("busy");
      return realGet(ref);
    });
    const r = await t.run();
    expect(r).toMatchObject({ checked: 2, failed: 1 });
    expect((await t.stored("q1")).periodsPaid).toBe(2);
    expect(t.deps.log).toHaveBeenCalledWith(expect.stringContaining("Q-2026-0008"));
  });

  it("stops at its time budget and says there is more", async () => {
    let clock = 0;
    const t = setup({
      quotes: [quote(plan(), { id: "q1" }), quote(plan({ id: "mp-2" }), { id: "q2" })],
    });
    const r = await t.run({ budgetMs: 10, clock: () => (clock += 20) });
    expect(r.more).toBe(true);
  });

  it("counts an email that failed to send", async () => {
    const t = setup({
      quotes: [quote(plan({ method: "invoice", card: null, cardAuth: null }))],
      today: "2027-02-07",
    });
    t.notify.planInvoice.mockResolvedValue({ ok: false, error: "down" });
    const r = await t.run();
    expect(r.emailFailed).toBe(1);
    expect(t.deps.log).toHaveBeenCalledWith(expect.stringContaining("down"));
  });
});
