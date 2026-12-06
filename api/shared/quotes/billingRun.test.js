// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";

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

afterEach(() => vi.useRealTimers());

function setup({ quotes, payments = [], today = "2027-02-10", charge, verify } = {}) {
  // Rows the fake repo creates are stamped with the clock: today's run time.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T08:00:00.000Z`) });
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

  it("doesn't charge a period the owner is recording as paid by hand", async () => {
    const t = setup({ quotes: [quote(plan({ manualPeriod: 2 }))] });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect((await t.stored()).charging || null).toBeNull();
  });

  it("starts a period the owner recorded by hand when that start failed, without charging", async () => {
    const manual = {
      id: "pay-m2",
      kind: "maintenance",
      manual: true,
      quoteId: "q1",
      quoteNumber: quote(plan()).quoteNumber,
      planRecordId: "mp-1",
      period: 2,
      amountMinor: 40000,
      currency: "GHS",
      method: "bank",
      status: "success",
      paystackReference: "MANUAL-2",
      paidAt: "2027-02-09T10:00:00.000Z",
    };
    const t = setup({ quotes: [quote(plan({ manualPeriod: 2 }))], payments: [manual] });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect(await t.stored()).toMatchObject({ periodsPaid: 2, status: "active" });
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("clears a mark left by a manual payment that was never written, so the plan is billed again", async () => {
    const t = setup({ quotes: [quote(plan({ manualPeriod: 2 }))] });
    await t.run();
    expect((await t.stored()).manualPeriod ?? null).toBeNull();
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

  it("charges again when Paystack never received a charge made a day earlier", async () => {
    const notFound = Object.assign(new Error("Transaction reference not found"), { status: 404 });
    let received = false;
    const t = setup({
      quotes: [quote(plan())],
      payments: [
        {
          id: "pay-auto",
          kind: "maintenance",
          automatic: true,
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
      charge: () => {
        received = true;
        return tx();
      },
      verify: () => {
        if (!received) throw notFound;
        return tx();
      },
    });
    await t.run();
    expect((await t.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("void");
    expect((await t.stored()).status).toBe("active");
    expect(t.notify.planMissed).not.toHaveBeenCalled();
    await t.run({ now: () => new Date("2027-02-11T08:00:00Z") });
    expect(t.charges).toHaveLength(1);
    expect(t.charges[0].reference).toBe("mnt-mp-1-2");
    expect((await t.stored()).periodsPaid).toBe(2);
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
    expect(r.failed).toBe(1); // counted and logged; the row stays pending for tomorrow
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

describe("runBilling: what Paystack's refusals mean", () => {
  it.each([[401], [403], [429], [500]])(
    "treats a %i from Paystack as not sent: no missed email, charged again next run",
    async (status) => {
      let calls = 0;
      const t = setup({
        quotes: [quote(plan())],
        charge: () => {
          calls += 1;
          if (calls === 1) throw Object.assign(new Error("nope"), { status });
          return tx();
        },
      });
      const r = await t.run();
      expect(r.failed).toBe(1);
      expect(t.notify.planMissed).not.toHaveBeenCalled();
      expect((await t.stored()).status).toBe("active");
      await t.run({ now: () => new Date("2027-02-11T08:00:00Z") });
      expect((await t.stored()).periodsPaid).toBe(2);
    },
  );

  it("treats a 400 from Paystack as a decline", async () => {
    const t = setup({
      quotes: [quote(plan())],
      charge: () => {
        throw Object.assign(new Error("Invalid authorization"), { status: 400 });
      },
    });
    await t.run();
    expect((await t.stored()).status).toBe("overdue");
  });

  it("doesn't charge a card the client removed after the run started", async () => {
    const t = setup({ quotes: [quote(plan())] });
    const realList = t.repo.listOpenPlans.bind(t.repo);
    t.repo.listOpenPlans = vi.fn(async () => {
      const snapshot = await realList();
      // The client switches to invoices while the run works through its list.
      await t.repo.updateWith("q1", (q) => ({
        maintenancePlan: { ...q.maintenancePlan, method: "invoice", card: null, cardAuth: null },
      }));
      return snapshot;
    });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect(await t.repo.findPaymentByReference("mnt-mp-1-2")).toBeNull();
  });

  it("charges nothing when another run already made the payment row", async () => {
    const t = setup({ quotes: [quote(plan())] });
    const realCreate = t.repo.createPayment.bind(t.repo);
    t.repo.createPayment = vi.fn(async (fields) => {
      await realCreate(fields); // the other run's row
      throw Object.assign(new Error("Conflict"), { code: 409 });
    });
    await t.run();
    expect(t.charges).toHaveLength(0);
  });

  it("calls a charge the webhook already marked failed missed, without charging again", async () => {
    const t = setup({
      quotes: [quote(plan())],
      payments: [
        {
          id: "pay-auto",
          kind: "maintenance",
          automatic: true,
          quoteId: "q1",
          quoteNumber: "Q-2026-0007",
          planRecordId: "mp-1",
          period: 2,
          amountMinor: 40000,
          currency: "GHS",
          status: "failed",
          paystackReference: "mnt-mp-1-2",
          createdAt: "2027-02-10T08:00:00.000Z",
        },
      ],
    });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect((await t.stored()).status).toBe("overdue");
    expect(t.notify.planMissed.mock.calls[0][2]).toEqual({ reason: "declined" });
  });

  it("sends each email once when two runs reach the same reminder", async () => {
    const overdue = plan({
      status: "overdue",
      dunning: { period: 2, since: "2027-02-10", reminders: 0 },
    });
    const t = setup({ quotes: [quote(overdue)], today: "2027-02-13" });
    await Promise.all([t.run(), t.run()]);
    expect(t.notify.planReminder).toHaveBeenCalledTimes(1);
  });
});

describe("runBilling: writes that lose a race", () => {
  // Cosmos retries decide after a 412: the first call sees the plan as read,
  // the retry sees it after another writer (here the client paying).
  const raceOnce = (repo, change) => {
    const real = repo.updateWith.bind(repo);
    let raced = false;
    repo.updateWith = vi.fn(async (id, decide) => {
      if (!raced) {
        raced = true;
        decide(await repo.get(id)); // the attempt that will get a 412
        await real(id, change);
      }
      return real(id, decide);
    });
  };

  it("sends no stop email when the client paid while the stop was being written", async () => {
    const overdue = plan({
      status: "overdue",
      dunning: { period: 2, since: "2027-02-10", reminders: 2 },
    });
    const t = setup({ quotes: [quote(overdue)], today: "2027-02-17" });
    raceOnce(t.repo, (q) => ({
      maintenancePlan: {
        ...q.maintenancePlan,
        status: "active",
        periodsPaid: 2,
        paidThrough: "2027-03-10",
        dunning: null,
      },
    }));
    const r = await t.run();
    expect(t.notify.planStopped).not.toHaveBeenCalled();
    expect((await t.stored()).status).toBe("active");
    expect(r.done).toEqual({});
  });

  it("marks the plan as charging, and doesn't charge when the client removed the card first", async () => {
    const t = setup({ quotes: [quote(plan())] });
    raceOnce(t.repo, (q) => ({
      maintenancePlan: { ...q.maintenancePlan, method: "invoice", card: null, cardAuth: null },
    }));
    await t.run();
    expect(t.charges).toHaveLength(0);

    const u = setup({
      quotes: [quote(plan())],
      charge: () => tx({ status: "pending" }),
      verify: () => tx({ status: "pending" }),
    });
    await u.run();
    expect((await u.stored()).charging).toBe(2);
  });

  it("gives up on a charge still pending after 3 days: missed, and the owner is told", async () => {
    const t = setup({
      quotes: [quote(plan({ charging: 2 }))],
      payments: [
        {
          id: "pay-auto",
          kind: "maintenance",
          automatic: true,
          quoteId: "q1",
          quoteNumber: "Q-2026-0007",
          planRecordId: "mp-1",
          period: 2,
          amountMinor: 40000,
          currency: "GHS",
          status: "pending",
          paystackReference: "mnt-mp-1-2",
          createdAt: "2027-02-10T08:00:00.000Z",
        },
      ],
      today: "2027-02-13",
      verify: () => tx({ status: "ongoing" }),
    });
    await t.run();
    expect((await t.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("failed");
    expect(await t.stored()).toMatchObject({ status: "overdue", charging: null });
    expect(t.notify.planMissed).toHaveBeenCalledTimes(1);
  });
});

describe("runBilling: charges that stay pending", () => {
  const autoRow = (over = {}) => ({
    id: "pay-auto",
    kind: "maintenance",
    automatic: true,
    quoteId: "q1",
    quoteNumber: "Q-2026-0007",
    planRecordId: "mp-1",
    period: 2,
    amountMinor: 40000,
    currency: "GHS",
    status: "pending",
    paystackReference: "mnt-mp-1-2",
    createdAt: "2027-02-10T08:00:00.000Z",
    ...over,
  });

  it("records a charge that succeeds after the run gave up on it", async () => {
    let state = "ongoing";
    const t = setup({
      quotes: [quote(plan({ charging: 2 }))],
      payments: [autoRow()],
      today: "2027-02-13",
      verify: () => tx({ status: state }),
    });
    await t.run();
    expect((await t.stored()).status).toBe("overdue");
    state = "success";
    const { settleMaintenancePayment } = await import("./settleMaintenance.js");
    const r = await settleMaintenancePayment({
      ...t.deps,
      reference: "mnt-mp-1-2",
      now: () => "2027-02-14T09:00:00.000Z",
    });
    expect(r.state).toBe("success");
    expect(await t.stored()).toMatchObject({ status: "active", periodsPaid: 2, dunning: null });
  });

  it("counts a resent charge's age from when it was sent", async () => {
    const t = setup({
      quotes: [quote(plan({ charging: 2 }))],
      payments: [autoRow({ status: "void" })],
      today: "2027-02-14",
      verify: () => tx({ status: "ongoing" }),
    });
    await t.run();
    expect(t.charges).toHaveLength(1);
    expect((await t.repo.findPaymentByReference("mnt-mp-1-2")).status).toBe("pending");
    expect(t.notify.planMissed).not.toHaveBeenCalled();
  });

  it("gives up on a charge Paystack keeps refusing to take after 3 days", async () => {
    const t = setup({
      quotes: [quote(plan({ charging: 2 }))],
      payments: [autoRow({ status: "void", attempts: 3 })],
      today: "2027-02-13",
    });
    await t.run();
    expect(t.charges).toHaveLength(0);
    expect(await t.stored()).toMatchObject({ status: "overdue", charging: null });
  });

  it("keeps settling a pending charge after the client cancels, and keeps the paid period", async () => {
    let state = "ongoing";
    const t = setup({
      quotes: [quote(plan({ charging: 2, cancelAt: "2027-02-10", cardAuth: null }))],
      payments: [autoRow()],
      today: "2027-02-11",
      verify: () => tx({ status: state }),
    });
    await t.run();
    expect((await t.stored()).status).toBe("active");
    state = "success";
    await t.run({ now: () => new Date("2027-02-12T08:00:00Z") });
    expect(await t.stored()).toMatchObject({
      periodsPaid: 2,
      cancelAt: "2027-03-10",
      status: "active",
    });
  });

  it("ends a cancelled plan quietly when its pending charge fails", async () => {
    const t = setup({
      quotes: [quote(plan({ charging: 2, cancelAt: "2027-02-10", cardAuth: null }))],
      payments: [autoRow()],
      today: "2027-02-11",
      verify: () => tx({ status: "failed" }),
    });
    await t.run();
    await t.run({ now: () => new Date("2027-02-12T08:00:00Z") });
    expect(t.notify.planMissed).not.toHaveBeenCalled();
    expect((await t.stored()).status).toBe("cancelled");
  });

  it("resends a void charge once when two runs reach it", async () => {
    const t = setup({
      quotes: [quote(plan({ charging: 2 }))],
      payments: [autoRow({ status: "void" })],
    });
    await Promise.all([t.run(), t.run({ now: () => new Date("2027-02-11T00:00:01Z") })]);
    expect(t.charges).toHaveLength(1);
  });
});
