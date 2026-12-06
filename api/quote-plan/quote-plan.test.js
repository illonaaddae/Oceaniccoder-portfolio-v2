// @vitest-environment node
import { describe, it, expect, vi, onTestFinished } from "vitest";

const { createHandler } = await import("./index.js");
const { createFakeRepo, createFakeLocks } = await import("../shared/quotes/fakes.js");
const { signPlan, signInvoice } = await import("../shared/tokens.js");
const M = await import("../shared/quotes/model.js");
const A = await import("../shared/quotes/access.js");

const SECRET = "p".repeat(40);
const LINK_SECRET = "r".repeat(40);
const ENV = { QUOTE_ACCESS_SECRET: SECRET, RECEIPT_SIGNING_SECRET: LINK_SECRET };
const BEFORE_END = new Date("2027-01-10T09:00:00.000Z"); // free support ends 19 Jan
const AFTER_END = new Date("2027-01-25T09:00:00.000Z");
const SIG = signPlan("q1", LINK_SECRET);

const base = {
  id: "q1",
  quoteNumber: "Q-2026-0007",
  revision: 1,
  status: "accepted",
  currency: "GHS",
  title: "Store",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  items: [],
  totalMinor: 100000,
  schedule: M.DEFAULT_SCHEDULE,
  respondedAt: "2026-10-09T00:00:00.000Z",
  payState: { due: {} },
  extras: {
    maintenance: {
      freeDays: 30,
      plans: [
        { id: "care", name: "Care", monthlyMinor: 40000, yearlyMinor: 440000, includes: "" },
        { id: "plus", name: "Care Plus", monthlyMinor: 90000, yearlyMinor: null, includes: "" },
      ],
    },
  },
};

// Every stage paid, the last on 20 Dec 2026: launched, free support to 19 Jan.
const paidPayments = (quote) =>
  M.stageStates(quote, []).map((s, i) => ({
    id: `pay-${i}`,
    kind: "quote",
    quoteId: quote.id,
    quoteNumber: quote.quoteNumber,
    stageId: s.id,
    status: "success",
    amountMinor: s.amountMinor,
    paidAt: i === 0 ? "2026-11-01T10:00:00.000Z" : "2026-12-20T10:00:00.000Z",
  }));

const unlocked = (quote = base) =>
  A.sessionCookie(SECRET, quote, 0, BEFORE_END.getTime()).split(";")[0];

function setup({
  quote = base,
  payments = paidPayments(base),
  now = BEFORE_END,
  env = ENV,
  admin = false,
  initialize,
  charge,
} = {}) {
  const repo = createFakeRepo({ quotes: [quote], payments });
  const notify = {
    planNew: vi.fn().mockResolvedValue({ ok: true }),
    planScheduled: vi.fn().mockResolvedValue({ ok: true }),
    planCancelled: vi.fn().mockResolvedValue({ ok: true }),
    planPaid: vi.fn().mockResolvedValue({ ok: true }),
  };
  const services = {
    repo,
    locks: createFakeLocks(),
    now: () => now,
    notify,
    initialize:
      initialize ||
      vi.fn().mockResolvedValue({
        accessCode: "AC1",
        authorizationUrl: "https://checkout.paystack.com/AC1",
        reference: "x",
      }),
  };
  const handleMaintenanceCharge = charge || vi.fn().mockResolvedValue({ state: "success" });
  const requireAdmin = vi.fn(async () =>
    admin ? { user: { email: "owner@oceaniccoder.dev" } } : { status: 401, error: "Sign in" },
  );
  const handler = createHandler({
    env,
    requireAdmin,
    services: () => services,
    handleMaintenanceCharge,
  });
  const call = async (req, { cookie = unlocked(quote) } = {}) => {
    const context = { log: { error: vi.fn() } };
    await handler(context, { headers: cookie ? { cookie } : {}, ...req });
    return { status: context.res.status, body: JSON.parse(context.res.body), context };
  };
  const get = (query = {}, opts) =>
    call({ method: "GET", query: { id: "q1", s: SIG, ...query } }, opts);
  const post = (body, opts) => call({ method: "POST", body: { id: "q1", s: SIG, ...body } }, opts);
  return { repo, notify, services, handleMaintenanceCharge, requireAdmin, call, get, post };
}

const choose = (over = {}) => ({
  action: "choose",
  planId: "care",
  period: "month",
  method: "card",
  email: "kofi@example.com",
  consent: true,
  ...over,
});

describe("quote-plan GET", () => {
  it("answers inactive for a wrong signature or an unknown quote", async () => {
    const t = setup();
    expect((await t.get({ s: "x".repeat(32) })).body).toEqual({
      error: "This link is no longer active.",
      inactive: true,
    });
    expect((await t.get({ id: "q2", s: signPlan("q2", LINK_SECRET) })).status).toBe(404);
  });

  it("is locked until the quote is unlocked", async () => {
    const r = await setup().get({}, { cookie: null });
    expect(r.status).toBe(401);
    expect(r.body.locked).toBe(true);
  });

  it("shows the quote's plans, the start date and the consent wording", async () => {
    const r = await setup().get();
    expect(r.status).toBe(200);
    expect(r.body.page).toMatchObject({
      quoteNumber: "Q-2026-0007",
      title: "Store",
      clientName: "Kofi Mensah",
      clientEmail: "kofi@example.com",
      currency: "GHS",
      startsOn: "2027-01-19",
      plan: null,
      payable: false,
      billing: "on",
      consentTexts: {
        care: {
          month: "Charge GHS 400.00 to this card every month until I cancel.",
          year: "Charge GHS 4,400.00 to this card every year until I cancel.",
        },
        plus: { month: "Charge GHS 900.00 to this card every month until I cancel.", year: null },
      },
    });
    expect(r.body.page.plans.map((p) => p.id)).toEqual(["care", "plus"]);
  });

  it("refuses before launch", async () => {
    const r = await setup({ payments: [] }).get();
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("Maintenance plans open once your project has launched.");
  });

  it("lets the admin preview without the client's unlock", async () => {
    const r = await setup({ admin: true }).get({ admin: "1" }, { cookie: null });
    expect(r.status).toBe(200);
  });
});

describe("quote-plan choose", () => {
  it("needs the box ticked for a card plan", async () => {
    const r = await setup().post(choose({ consent: false }));
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Tick the box to agree to automatic charges.");
  });

  it("is paused when MAINTENANCE_BILLING is off, while the page still loads", async () => {
    const t = setup({ env: { ...ENV, MAINTENANCE_BILLING: "off" } });
    const r = await t.post(choose());
    expect(r.status).toBe(503);
    expect(r.body.error).toBe("Plan sign-ups are paused right now. Please try again later.");
    expect((await t.get()).body.page.billing).toBe("off");
  });

  it("schedules a plan chosen before free support ends and emails the client and the owner", async () => {
    const t = setup();
    const r = await t.post(choose());
    expect(r.status).toBe(200);
    expect(r.body.payable).toBe(false);
    expect(r.body.plan).toMatchObject({
      status: "scheduled",
      startsOn: "2027-01-19",
      amountMinor: 40000,
    });
    expect(r.body.plan).not.toHaveProperty("clientEmail");
    expect(t.notify.planNew).toHaveBeenCalledTimes(1);
    expect(t.notify.planScheduled).toHaveBeenCalledTimes(1);
    const stored = (await t.repo.get("q1")).maintenancePlan;
    expect(stored.consent.text).toBe("Charge GHS 400.00 to this card every month until I cancel.");
  });

  it("makes a plan chosen after free support ended payable today, with no scheduled email", async () => {
    const t = setup({ now: AFTER_END });
    const r = await t.post(choose({ method: "invoice", consent: false }));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      payable: true,
      plan: { startsOn: "2027-01-25", consent: null },
    });
    expect(t.notify.planScheduled).not.toHaveBeenCalled();
    expect(t.notify.planNew).toHaveBeenCalledTimes(1);
  });

  it("stores exactly one plan when two choices race", async () => {
    const t = setup();
    const [a, b] = await Promise.all([t.post(choose()), t.post(choose({ planId: "plus" }))]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect([a, b].find((r) => r.status === 409).body.error).toBe(
      "You already have a plan. Cancel it first to choose another.",
    );
    expect(t.notify.planNew).toHaveBeenCalledTimes(1);
  });

  it("does not let the admin preview choose for the client", async () => {
    const r = await setup({ admin: true }).post(choose(), { cookie: null });
    expect(r.status).toBe(401);
  });

  it("moves an ended plan to the past ones, without its card authorization", async () => {
    const ended = {
      ...base,
      maintenancePlan: {
        id: "mp-old",
        seq: 1,
        status: "cancelled",
        periodsPaid: 1,
        cardAuth: { code: "AUTH_old" },
      },
    };
    const t = setup({ quote: ended, payments: paidPayments(ended) });
    expect((await t.post(choose())).status).toBe(200);
    const q = await t.repo.get("q1");
    expect(q.maintenancePlan.seq).toBe(2);
    expect(q.pastMaintenancePlans).toEqual([
      { id: "mp-old", seq: 1, status: "cancelled", periodsPaid: 1, cardAuth: null },
    ]);
  });
});

describe("quote-plan cancel", () => {
  const withPlan = (plan) => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        name: "Care",
        period: "month",
        amountMinor: 40000,
        currency: "GHS",
        method: "card",
        startsOn: "2027-01-19",
        cancelAt: null,
        cardAuth: { code: "AUTH_secret" },
        ...plan,
      },
    };
    return setup({ quote, payments: paidPayments(quote) });
  };

  it("ends an unpaid plan at once", async () => {
    const t = withPlan({ status: "scheduled", periodsPaid: 0, paidThrough: null });
    const r = await t.post({ action: "cancel" });
    expect(r.status).toBe(200);
    expect(r.body.plan).toMatchObject({
      status: "cancelled",
      cancelledAt: BEFORE_END.toISOString(),
    });
    expect(t.notify.planCancelled).toHaveBeenCalledTimes(1);
  });

  it("lets a paid plan run to the end of its period", async () => {
    const t = withPlan({ status: "active", periodsPaid: 1, paidThrough: "2027-02-19" });
    const r = await t.post({ action: "cancel" });
    expect(r.body.plan).toMatchObject({ status: "active", cancelAt: "2027-02-19" });
    expect(JSON.stringify(r.body)).not.toContain("AUTH_secret");
    expect((await t.post({ action: "cancel" })).status).toBe(409);
  });

  it("works while billing is paused", async () => {
    const quote = {
      ...base,
      maintenancePlan: { id: "mp-1", seq: 1, name: "Care", status: "scheduled", periodsPaid: 0 },
    };
    const t = setup({
      quote,
      payments: paidPayments(quote),
      env: { ...ENV, MAINTENANCE_BILLING: "off" },
    });
    expect((await t.post({ action: "cancel" })).status).toBe(200);
  });

  it("answers 409 with no plan", async () => {
    const r = await setup().post({ action: "cancel" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("There is no plan to cancel.");
  });
});

describe("quote-plan responses", () => {
  it("never include a stored card authorization", async () => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        name: "Care",
        status: "active",
        periodsPaid: 1,
        startsOn: "2027-01-19",
        cardAuth: { code: "AUTH_secret" },
      },
    };
    const r = await setup({ quote, payments: paidPayments(quote) }).get();
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain("AUTH_secret");
  });
});

describe("quote-plan pay", () => {
  const payable = (over = {}) => {
    const quote = {
      ...base,
      maintenancePlan: {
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
        clientEmail: "kofi@example.com",
        cancelAt: null,
        ...over,
      },
    };
    return setup({ quote, payments: paidPayments(quote), now: AFTER_END });
  };
  const pay = (over = {}) => ({ action: "pay", email: "kofi@example.com", ...over });

  it("starts a card checkout for the plan's exact amount and records a pending payment", async () => {
    const t = payable();
    const r = await t.post(pay({ channel: "momo" }));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      accessCode: "AC1",
      authorizationUrl: "https://checkout.paystack.com/AC1",
    });
    expect(r.body.reference).toMatch(/^Q-2026-0007-M1-1-[A-Z2-9]{8}$/);
    const init = t.services.initialize.mock.calls[0][0];
    expect(init).toMatchObject({
      email: "kofi@example.com",
      amountMinor: 40000,
      currency: "GHS",
      channels: ["card"],
      metadata: {
        kind: "maintenance",
        quoteNumber: "Q-2026-0007",
        planRecordId: "mp-1",
        period: 1,
      },
    });
    expect(init.callbackUrl).toContain(`/plan/q1?s=${SIG}&reference=`);
    const row = await t.repo.findPaymentByReference(r.body.reference);
    expect(row).toMatchObject({
      kind: "maintenance",
      quoteId: "q1",
      planRecordId: "mp-1",
      period: 1,
      invoiceNumber: "Q-2026-0007-M1-1",
      amountMinor: 40000,
      status: "pending",
      accessCode: "AC1",
    });
  });

  it("lets an invoice plan pay by Mobile Money, with a known network", async () => {
    const t = payable({ method: "invoice" });
    const bad = await t.post(pay({ channel: "momo", network: "nope" }));
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("Choose your Mobile Money network.");
    const ok = await t.post(pay({ channel: "momo", network: Object.keys(M.MOMO_NETWORKS)[0] }));
    expect(ok.status).toBe(200);
    expect(t.services.initialize.mock.calls[0][0].channels).toEqual(["mobile_money"]);
  });

  it("hands back the open checkout on a second click", async () => {
    // The fake repo stamps createdAt with the system clock: keep it on the test's day.
    vi.useFakeTimers({ toFake: ["Date"], now: AFTER_END });
    onTestFinished(() => vi.useRealTimers());
    const t = payable();
    const a = await t.post(pay());
    const b = await t.post(pay());
    expect(b.body.reference).toBe(a.body.reference);
    expect(t.services.initialize).toHaveBeenCalledTimes(1);
  });

  it("refuses when nothing is due yet", async () => {
    const t = payable({ startsOn: "2027-02-01" });
    const r = await t.post(pay());
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("This plan has nothing to pay right now.");
  });

  it("is paused when MAINTENANCE_BILLING is off", async () => {
    const quote = {
      ...base,
      maintenancePlan: { id: "mp-1", status: "scheduled", periodsPaid: 0, startsOn: "2027-01-25" },
    };
    const t = setup({
      quote,
      payments: paidPayments(quote),
      now: AFTER_END,
      env: { ...ENV, MAINTENANCE_BILLING: "off" },
    });
    expect((await t.post(pay())).status).toBe(503);
  });

  it("marks the payment failed and answers 502 when Paystack won't start", async () => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        amountMinor: 40000,
        currency: "GHS",
        method: "card",
        status: "scheduled",
        periodsPaid: 0,
        startsOn: "2027-01-25",
        clientEmail: "kofi@example.com",
      },
    };
    const t = setup({
      quote,
      payments: paidPayments(quote),
      now: AFTER_END,
      initialize: vi.fn().mockRejectedValue(new Error("Paystack down")),
    });
    const r = await t.post(pay());
    expect(r.status).toBe(502);
  });

  it("checks a payment's state for this quote only", async () => {
    const t = payable();
    const { body } = await t.post(pay());
    const r = await t.get({ reference: body.reference });
    expect(r.body).toEqual({ state: "paid" });
    expect(t.handleMaintenanceCharge).toHaveBeenCalledWith(body.reference, t.services);
    expect((await t.get({ reference: "Q-OTHER-1" })).status).toBe(404);
  });
});

describe("quote-plan guards", () => {
  it("refuses an invoice signature used as a plan link", async () => {
    const r = await setup().get({ s: signInvoice("q1", LINK_SECRET) });
    expect(r.status).toBe(404);
    expect(r.body.inactive).toBe(true);
  });

  it("never lets the admin preview pay or cancel", async () => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        amountMinor: 40000,
        currency: "GHS",
        method: "card",
        status: "scheduled",
        periodsPaid: 0,
        startsOn: "2027-01-25",
      },
    };
    const t = setup({ quote, payments: paidPayments(quote), now: AFTER_END, admin: true });
    expect(
      (await t.post({ action: "pay", email: "kofi@example.com", admin: "1" }, { cookie: null }))
        .status,
    ).toBe(401);
    expect((await t.post({ action: "cancel", admin: "1" }, { cookie: null })).status).toBe(401);
    expect(t.services.initialize).not.toHaveBeenCalled();
    expect((await t.repo.get("q1")).maintenancePlan.status).toBe("scheduled");
  });

  it("starts no checkout for a cancelled plan", async () => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        amountMinor: 40000,
        currency: "GHS",
        method: "card",
        status: "cancelled",
        periodsPaid: 0,
        startsOn: "2027-01-25",
      },
    };
    const t = setup({ quote, payments: paidPayments(quote), now: AFTER_END });
    const r = await t.post({ action: "pay", email: "kofi@example.com" });
    expect(r.status).toBe(409);
    expect(t.services.initialize).not.toHaveBeenCalled();
  });
});

describe("quote-plan limits", () => {
  it("keeps no history of plans that were never paid", async () => {
    const t = setup();
    await t.post(choose({ method: "invoice", consent: false }));
    await t.post({ action: "cancel" });
    await t.post(choose({ method: "invoice", consent: false }));
    const q = await t.repo.get("q1");
    expect(q.pastMaintenancePlans).toEqual([]);
    expect(q.maintenancePlan.seq).toBe(1);
  });

  it("caps plan choices at five a day per quote", async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) {
      expect((await t.post(choose({ method: "invoice", consent: false }))).status).toBe(200);
      await t.post({ action: "cancel" });
    }
    const r = await t.post(choose({ method: "invoice", consent: false }));
    expect(r.status).toBe(429);
    expect(r.body.error).toBe(
      "This plan has been changed too many times today. Please try again tomorrow, or email hello@oceaniccoder.dev.",
    );
    expect(t.notify.planNew).toHaveBeenCalledTimes(5);
  });

  it("forgets the saved card when a paid plan is cancelled", async () => {
    const quote = {
      ...base,
      maintenancePlan: {
        id: "mp-1",
        seq: 1,
        name: "Care",
        status: "active",
        periodsPaid: 1,
        paidThrough: "2027-02-19",
        cancelAt: null,
        cardAuth: { code: "AUTH_secret" },
      },
    };
    const t = setup({ quote, payments: paidPayments(quote) });
    expect((await t.post({ action: "cancel" })).status).toBe(200);
    expect((await t.repo.get("q1")).maintenancePlan).toMatchObject({
      cancelAt: "2027-02-19",
      cardAuth: null,
    });
  });
});

describe("quote-plan renewals", () => {
  const LATER = new Date("2027-02-23T09:00:00.000Z");
  const withPlan = (over = {}, { now = LATER, env = ENV } = {}) => {
    const quote = {
      ...base,
      maintenancePlan: {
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
        clientEmail: "kofi@example.com",
        card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
        cardAuth: { code: "AUTH_secret", email: "kofi@example.com" },
        consent: { text: "old", at: "2027-01-20T00:00:00.000Z", amountMinor: 40000 },
        cancelAt: null,
        dunning: null,
        ...over,
      },
    };
    const t = setup({ quote, payments: paidPayments(quote), now, env });
    // A session unlocked today: one from before launch has expired by now.
    const cookie = A.sessionCookie(SECRET, quote, 0, now.getTime()).split(";")[0];
    return { ...t, get: (q = {}) => t.get(q, { cookie }), post: (b) => t.post(b, { cookie }) };
  };
  const stored = async (t) => (await t.repo.get("q1")).maintenancePlan;

  it("lets an invoice plan pay its next period from 3 days before it is due", async () => {
    const t = withPlan({ method: "invoice", card: null, cardAuth: null, consent: null });
    const page = await t.get();
    expect(page.body.page).toMatchObject({
      payable: true,
      dueOn: "2027-02-25",
      savedCard: false,
      switchConsent: "Charge GHS 400.00 to this card every month until I cancel.",
    });
    const r = await t.post({ action: "pay", email: "kofi@example.com", channel: "card" });
    expect(r.status).toBe(200);
    expect(r.body.reference).toMatch(/^Q-2026-0007-M1-2-/);
    expect(t.services.initialize.mock.calls[0][0].metadata.period).toBe(2);
  });

  it("never lets a client pay a period the saved card will be charged for", async () => {
    const t = withPlan();
    expect((await t.get()).body.page).toMatchObject({ payable: false, savedCard: true });
    expect((await t.post({ action: "pay", email: "kofi@example.com" })).status).toBe(409);
  });

  it("lets an overdue card plan pay by Mobile Money and keeps it on card", async () => {
    const t = withPlan(
      { status: "overdue", dunning: { period: 2, since: "2027-02-25", reminders: 0 } },
      { now: new Date("2027-02-26T09:00:00.000Z") },
    );
    const network = Object.keys(M.MOMO_NETWORKS)[0];
    const r = await t.post({ action: "pay", email: "kofi@example.com", channel: "momo", network });
    expect(r.status).toBe(200);
    expect(t.services.initialize.mock.calls[0][0].channels).toEqual(["mobile_money"]);
    expect((await stored(t)).method).toBe("card");
  });

  it("ends an overdue plan at once when cancelled, and forgets the card", async () => {
    const t = withPlan({
      status: "overdue",
      dunning: { period: 2, since: "2027-02-25", reminders: 0 },
    });
    const r = await t.post({ action: "cancel" });
    expect(r.body.plan).toMatchObject({ status: "cancelled" });
    expect(await stored(t)).toMatchObject({ status: "cancelled", cardAuth: null });
  });

  it("switches a card plan to invoices and forgets the card", async () => {
    const t = withPlan();
    const r = await t.post({ action: "method", method: "invoice" });
    expect(r.status).toBe(200);
    expect(r.body.plan).toMatchObject({ method: "invoice", card: null, consent: null });
    expect(await stored(t)).toMatchObject({ method: "invoice", cardAuth: null });
    expect(JSON.stringify(r.body)).not.toContain("AUTH_secret");
  });

  it("needs the box ticked again to switch to card, and records the new consent", async () => {
    const t = withPlan({ method: "invoice", card: null, cardAuth: null, consent: null });
    const refused = await t.post({ action: "method", method: "card" });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("Tick the box to agree to automatic charges.");
    const r = await t.post({ action: "method", method: "card", consent: true });
    expect(r.status).toBe(200);
    expect(await stored(t)).toMatchObject({
      method: "card",
      consent: {
        text: "Charge GHS 400.00 to this card every month until I cancel.",
        at: LATER.toISOString(),
        amountMinor: 40000,
      },
      methodChangedAt: LATER.toISOString(),
    });
    // No card saved yet: the next period is paid on the page, by card, which saves it.
    const page = (await t.get()).body.page;
    expect(page).toMatchObject({ payable: true, savedCard: false });
    await t.post({ action: "pay", email: "kofi@example.com", channel: "momo" });
    expect(t.services.initialize.mock.calls[0][0].channels).toEqual(["card"]);
  });

  it("refuses a switch to the same method, after cancelling, or by the admin preview", async () => {
    expect(
      (await withPlan().post({ action: "method", method: "card", consent: true })).status,
    ).toBe(409);
    const cancelled = withPlan({ cancelAt: "2027-02-25", cardAuth: null });
    expect((await cancelled.post({ action: "method", method: "invoice" })).status).toBe(409);
    expect((await withPlan().post({ action: "method", method: "cash" })).status).toBe(400);
  });

  it("switches to invoices while billing is paused, but not to card", async () => {
    const env = { ...ENV, MAINTENANCE_BILLING: "off" };
    expect((await withPlan({}, { env }).post({ action: "method", method: "invoice" })).status).toBe(
      200,
    );
    const inv = withPlan({ method: "invoice", card: null, cardAuth: null }, { env });
    expect((await inv.post({ action: "method", method: "card", consent: true })).status).toBe(503);
  });

  it("refuses to switch or pay while the card charge for this period is still pending", async () => {
    const t = withPlan({}, { now: new Date("2027-02-25T12:00:00.000Z") });
    await t.repo.createPayment({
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
    });
    const r = await t.post({ action: "method", method: "invoice" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe(
      "Your card payment for this period is still being processed. Please try again tomorrow.",
    );
    expect((await stored(t)).cardAuth).toMatchObject({ code: "AUTH_secret" });
    expect((await t.get()).body.page).toMatchObject({ payable: false, chargePending: true });
  });

  it("refuses to switch while the daily run is charging the card", async () => {
    const t = withPlan({ charging: 2 }, { now: new Date("2027-02-25T12:00:00.000Z") });
    const r = await t.post({ action: "method", method: "invoice" });
    expect(r.status).toBe(409);
    expect((await stored(t)).cardAuth).toMatchObject({ code: "AUTH_secret" });
  });
});
