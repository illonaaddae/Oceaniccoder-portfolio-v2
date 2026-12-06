// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const actions = (await import("./actions.js")).default || (await import("./actions.js"));
const { createFakeRepo, createFakeLocks } = await import("../shared/quotes/fakes.js");

const NOW = new Date("2027-02-26T09:00:00.000Z");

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
  startsOn: "2027-01-25",
  periodsPaid: 1,
  paidThrough: "2027-02-25",
  clientEmail: "plan@example.com",
  card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
  cardAuth: { code: "AUTH_secret", email: "plan@example.com" },
  cancelAt: null,
  cancelledAt: null,
  dunning: null,
  createdAt: "2027-01-20T10:00:00.000Z",
  startedAt: "2027-01-25T10:00:00.000Z",
  ...over,
});
const quote = (id, p, over = {}) => ({
  id,
  quoteNumber: `Q-2026-00${id.slice(1).padStart(2, "0")}`,
  status: "accepted",
  currency: "GHS",
  title: `Site ${id}`,
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  maintenancePlan: p,
  ...over,
});
const paidRow = {
  id: "pay-1",
  kind: "maintenance",
  quoteId: "q1",
  quoteNumber: "Q-2026-0001",
  planRecordId: "mp-1",
  period: 1,
  invoiceNumber: "Q-2026-0001-M1-1",
  amountMinor: 40000,
  currency: "GHS",
  method: "card",
  status: "success",
  paystackReference: "Q-2026-0001-M1-1-ABCDEFGH",
  paidAt: "2027-01-25T10:00:00.000Z",
  createdAt: "2027-01-25T09:59:00.000Z",
};

function setup({ quotes = [quote("q1", plan())], payments = [paidRow], env = {} } = {}) {
  const repo = createFakeRepo({ quotes, payments });
  const notify = {
    planCancelled: vi.fn().mockResolvedValue({ ok: true }),
    planFirstPay: vi.fn().mockResolvedValue({ ok: true }),
    planInvoice: vi.fn().mockResolvedValue({ ok: true }),
    planReminder: vi.fn().mockResolvedValue({ ok: true }),
    planPaid: vi.fn().mockResolvedValue({ ok: true }),
    paymentProblem: vi.fn().mockResolvedValue({ ok: true }),
  };
  const svc = { repo, locks: createFakeLocks(), notify, now: () => NOW, env };
  const admin = { email: "owner@example.com" };
  const act = (name, input = {}) => actions[name](svc, input, { admin });
  const stored = async (id = "q1") => (await repo.get(id)).maintenancePlan;
  return { repo, notify, svc, act, stored };
}

describe("admin: listPlans", () => {
  it("lists one row per plan, current and past, with no card authorization", async () => {
    const past = { ...plan({ id: "mp-0", seq: 1, status: "cancelled" }), cardAuth: null };
    const t = setup({
      quotes: [
        quote("q1", plan(), { pastMaintenancePlans: [past] }),
        quote(
          "q2",
          plan({
            id: "mp-2",
            status: "overdue",
            dunning: { period: 2, since: "2027-02-25", reminders: 0 },
          }),
        ),
        quote("q3", null),
      ],
    });
    const r = await t.act("listPlans");
    expect(r.billing).toBe("on");
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toMatchObject({
      quoteId: "q2",
      current: true,
      nextOn: "2027-02-25",
      stopsOn: "2027-03-04",
      plan: { id: "mp-2", status: "overdue", clientEmail: "plan@example.com" },
    });
    expect(r.rows.find((x) => x.plan.id === "mp-0")).toMatchObject({
      current: false,
      nextOn: null,
    });
    expect(JSON.stringify(r)).not.toContain("AUTH_secret");
  });

  it("says when billing is paused, or set to a value that pauses it", async () => {
    expect((await setup({ env: { MAINTENANCE_BILLING: "off" } }).act("listPlans")).billing).toBe(
      "off",
    );
    expect((await setup({ env: { MAINTENANCE_BILLING: "maybe" } }).act("listPlans")).billing).toBe(
      "invalid",
    );
  });
});

describe("admin: planDetail", () => {
  it("shows the plan's payments and what happened, newest first", async () => {
    const t = setup({
      quotes: [
        quote(
          "q1",
          plan({
            status: "overdue",
            dunning: { period: 2, since: "2027-02-25", reminders: 1 },
            methodChangedAt: "2027-02-01T10:00:00.000Z",
          }),
        ),
      ],
    });
    const r = await t.act("planDetail", { quoteId: "q1", planRecordId: "mp-1" });
    expect(r.payments.map((p) => p.paystackReference)).toEqual(["Q-2026-0001-M1-1-ABCDEFGH"]);
    expect(r.events.map((e) => e.text)).toEqual([
      "Reminder sent",
      "Payment missed (period 2)",
      "Switched to card",
      "Paid GHS 400.00 for period 1 (card)",
      "Plan started",
      "Chose Care, monthly, card",
    ]);
    expect(JSON.stringify(r)).not.toContain("AUTH_secret");
  });

  it("answers 404 for an unknown plan", async () => {
    await expect(
      setup().act("planDetail", { quoteId: "q1", planRecordId: "nope" }),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("admin: planCancel", () => {
  it("lets a paid plan run to the end of its period, forgets the card and emails the client", async () => {
    const t = setup();
    await t.act("planCancel", { quoteId: "q1", planRecordId: "mp-1" });
    expect(await t.stored()).toMatchObject({
      status: "active",
      cancelAt: "2027-02-25",
      cardAuth: null,
    });
    expect(t.notify.planCancelled).toHaveBeenCalledTimes(1);
  });

  it("ends an overdue plan at once, and refuses a second cancel", async () => {
    const t = setup({ quotes: [quote("q1", plan({ status: "overdue" }))] });
    await t.act("planCancel", { quoteId: "q1", planRecordId: "mp-1" });
    expect((await t.stored()).status).toBe("cancelled");
    await expect(
      t.act("planCancel", { quoteId: "q1", planRecordId: "mp-1" }),
    ).rejects.toMatchObject({
      status: 409,
    });
  });
});

describe("admin: planSendLink", () => {
  it("sends the reminder for an overdue plan, the first-payment email for a new one, the invoice for a renewal", async () => {
    const overdue = setup({
      quotes: [
        quote(
          "q1",
          plan({ status: "overdue", dunning: { period: 2, since: "2027-02-25", reminders: 0 } }),
        ),
      ],
    });
    await overdue.act("planSendLink", { quoteId: "q1", planRecordId: "mp-1" });
    expect(overdue.notify.planReminder).toHaveBeenCalledTimes(1);

    const first = setup({
      quotes: [
        quote(
          "q1",
          plan({ status: "scheduled", periodsPaid: 0, paidThrough: null, startsOn: "2027-02-20" }),
        ),
      ],
    });
    await first.act("planSendLink", { quoteId: "q1", planRecordId: "mp-1" });
    expect(first.notify.planFirstPay).toHaveBeenCalledTimes(1);

    const renewal = setup({
      quotes: [
        quote(
          "q1",
          plan({ method: "invoice", card: null, cardAuth: null, paidThrough: "2027-02-27" }),
        ),
      ],
    });
    await renewal.act("planSendLink", { quoteId: "q1", planRecordId: "mp-1" });
    expect(renewal.notify.planInvoice).toHaveBeenCalledTimes(1);
  });

  it("refuses when nothing is due, and answers 502 when the email fails", async () => {
    const t = setup({ quotes: [quote("q1", plan({ paidThrough: "2027-03-25" }))] });
    await expect(
      t.act("planSendLink", { quoteId: "q1", planRecordId: "mp-1" }),
    ).rejects.toMatchObject({ status: 409 });
    const u = setup({
      quotes: [
        quote(
          "q1",
          plan({ status: "overdue", dunning: { period: 2, since: "2027-02-25", reminders: 0 } }),
        ),
      ],
    });
    u.notify.planReminder.mockResolvedValue({ ok: false, error: "down" });
    await expect(
      u.act("planSendLink", { quoteId: "q1", planRecordId: "mp-1" }),
    ).rejects.toMatchObject({ status: 502 });
  });
});

describe("admin: planMarkPaid", () => {
  const overdue = () =>
    setup({
      quotes: [
        quote(
          "q1",
          plan({ status: "overdue", dunning: { period: 2, since: "2027-02-25", reminders: 0 } }),
        ),
      ],
    });

  it("records a bank transfer for the next period, restarts the plan and keeps the card", async () => {
    const t = overdue();
    const r = await t.act("planMarkPaid", {
      quoteId: "q1",
      planRecordId: "mp-1",
      method: "bank",
      reference: "GCB-12345",
    });
    expect(await t.stored()).toMatchObject({
      status: "active",
      periodsPaid: 2,
      paidThrough: "2027-03-25",
      dunning: null,
      method: "card",
      cardAuth: { code: "AUTH_secret" },
    });
    const row = r.payments.find((p) => p.period === 2);
    expect(row).toMatchObject({
      kind: "maintenance",
      manual: true,
      status: "success",
      method: "bank",
      bankReference: "GCB-12345",
      recordedBy: "owner@example.com",
      amountMinor: 40000,
    });
    expect(t.notify.planPaid).toHaveBeenCalledTimes(1);
  });

  it("never records one period twice, even when two clicks race", async () => {
    const t = overdue();
    const input = { quoteId: "q1", planRecordId: "mp-1", method: "bank", reference: "R1" };
    const results = await Promise.allSettled([
      t.act("planMarkPaid", input),
      t.act("planMarkPaid", input),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await t.stored()).periodsPaid).toBe(2);
  });

  it("needs a method and a reference, and refuses while the card is being charged", async () => {
    const t = overdue();
    await expect(
      t.act("planMarkPaid", {
        quoteId: "q1",
        planRecordId: "mp-1",
        method: "gold",
        reference: "x",
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      t.act("planMarkPaid", { quoteId: "q1", planRecordId: "mp-1", method: "bank", reference: "" }),
    ).rejects.toMatchObject({ status: 400 });
    const c = setup({ quotes: [quote("q1", plan({ charging: 2 }))] });
    await expect(
      c.act("planMarkPaid", {
        quoteId: "q1",
        planRecordId: "mp-1",
        method: "bank",
        reference: "R",
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
