import { describe, it, expect, vi } from "vitest";
import P from "./maintenancePlan";

const NOW = new Date("2027-01-10T09:00:00.000Z");

const quote = (over = {}) => ({
  id: "q1",
  quoteNumber: "Q-2026-0007",
  status: "accepted",
  currency: "GHS",
  clientName: "Ama Mensah",
  clientEmail: "ama@example.com",
  extras: {
    maintenance: {
      freeDays: 30,
      plans: [
        { id: "care", name: "Care", monthlyMinor: 40000, yearlyMinor: 440000, includes: "" },
        { id: "plus", name: "Care Plus", monthlyMinor: 90000, yearlyMinor: null, includes: "" },
      ],
    },
  },
  ...over,
});

const offer = (freeEndsAt = "2027-01-12T10:00:00.000Z") => ({ freeEndsAt });

const choice = (over = {}) => ({
  planId: "care",
  period: "month",
  method: "card",
  email: "ama@example.com",
  consent: true,
  ...over,
});

describe("billingEnabled", () => {
  it("is on when unset, empty or on, and off when off", () => {
    expect(P.billingEnabled({})).toBe(true);
    expect(P.billingEnabled({ MAINTENANCE_BILLING: "" })).toBe(true);
    expect(P.billingEnabled({ MAINTENANCE_BILLING: "on" })).toBe(true);
    expect(P.billingEnabled({ MAINTENANCE_BILLING: "off" })).toBe(false);
  });

  it("refuses any other value with a 503, logging it once", () => {
    const log = vi.fn();
    for (let i = 0; i < 2; i++) {
      let err;
      try {
        P.billingEnabled({ MAINTENANCE_BILLING: "maybe" }, log);
      } catch (e) {
        err = e;
      }
      expect(err.status).toBe(503);
      expect(err.message).toBe(
        "Maintenance billing is unavailable right now. Please try again later.",
      );
    }
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe("dates", () => {
  it("gives the UTC day", () => {
    expect(P.isoDay(new Date("2027-01-10T23:59:00.000Z"))).toBe("2027-01-10");
  });

  it("starts on the day free support ends, or today when that has passed", () => {
    expect(P.startDate(offer("2027-01-12T10:00:00.000Z"), NOW)).toBe("2027-01-12");
    expect(P.startDate(offer("2027-01-05T10:00:00.000Z"), NOW)).toBe("2027-01-10");
  });

  it("ends periods a calendar month or year on, keeping the start day where the month has it", () => {
    expect(P.periodEnd("2027-01-31", "month", 1)).toBe("2027-02-28");
    expect(P.periodEnd("2027-01-31", "month", 2)).toBe("2027-03-31");
    expect(P.periodEnd("2028-01-31", "month", 1)).toBe("2028-02-29");
    expect(P.periodEnd("2027-01-15", "month", 12)).toBe("2028-01-15");
    expect(P.periodEnd("2027-01-15", "year", 1)).toBe("2028-01-15");
    expect(P.periodEnd("2028-02-29", "year", 1)).toBe("2029-02-28");
  });
});

describe("consentText", () => {
  it("states the amount and how often", () => {
    expect(P.consentText(40000, "GHS", "month")).toBe(
      "Charge GHS 400.00 to this card every month until I cancel.",
    );
    expect(P.consentText(220000, "USD", "year")).toBe(
      "Charge USD 2,200.00 to this card every year until I cancel.",
    );
  });
});

describe("chooseError", () => {
  const err = (over, q = quote(), o = offer()) => P.chooseError(q, o, choice(over));

  it("accepts a valid choice", () => {
    expect(err({})).toBeNull();
    expect(err({ method: "invoice", consent: false })).toBeNull();
  });

  it("refuses before launch", () => {
    expect(P.chooseError(quote(), null, choice())).toBe(
      "Maintenance plans open once your project has launched.",
    );
  });

  it("refuses a second plan while one is scheduled or active, but not after one ended", () => {
    const msg = "You already have a plan. Cancel it first to choose another.";
    expect(err({}, quote({ maintenancePlan: { status: "scheduled" } }))).toBe(msg);
    expect(err({}, quote({ maintenancePlan: { status: "active" } }))).toBe(msg);
    expect(err({}, quote({ maintenancePlan: { status: "cancelled" } }))).toBeNull();
  });

  it("names each bad field", () => {
    expect(err({ planId: "gold" })).toBe("Choose one of the plans on your quote.");
    expect(err({ period: "week" })).toBe("Choose monthly, or yearly where the plan offers it.");
    expect(err({ planId: "plus", period: "year" })).toBe(
      "Choose monthly, or yearly where the plan offers it.",
    );
    expect(err({ method: "cheque" })).toBe("Choose card or invoice.");
    expect(err({ email: "ama@" })).toBe("Enter a valid email for your receipts.");
    expect(err({ consent: false })).toBe("Tick the box to agree to automatic charges.");
    expect(err({ consent: "yes" })).toBe("Tick the box to agree to automatic charges.");
  });
});

describe("newPlan", () => {
  it("snapshots the chosen price and records card consent", () => {
    const plan = P.newPlan({
      quote: quote(),
      offer: offer(),
      choice: choice({ period: "year" }),
      now: NOW,
      seq: 1,
    });
    expect(plan).toMatchObject({
      seq: 1,
      planId: "care",
      name: "Care",
      period: "year",
      amountMinor: 440000,
      currency: "GHS",
      method: "card",
      status: "scheduled",
      startsOn: "2027-01-12",
      periodsPaid: 0,
      paidThrough: null,
      clientEmail: "ama@example.com",
      consent: {
        text: "Charge GHS 4,400.00 to this card every year until I cancel.",
        at: NOW.toISOString(),
        amountMinor: 440000,
      },
      card: null,
      cardAuth: null,
      cancelAt: null,
      cancelledAt: null,
      startedAt: null,
      createdAt: NOW.toISOString(),
    });
    expect(plan.id).toMatch(/^mp-[0-9a-f]{20}$/);
  });

  it("stores no consent for an invoice plan", () => {
    const plan = P.newPlan({
      quote: quote(),
      offer: offer(),
      choice: choice({ method: "invoice", consent: false }),
      now: NOW,
      seq: 2,
    });
    expect(plan.consent).toBeNull();
    expect(plan.amountMinor).toBe(40000);
  });
});

describe("payable", () => {
  const plan = (over) => ({ status: "scheduled", periodsPaid: 0, startsOn: "2027-01-10", ...over });
  it("is payable from its start day until the first period is paid", () => {
    expect(P.payable(plan({}), NOW)).toBe(true);
    expect(P.payable(plan({ startsOn: "2027-01-11" }), NOW)).toBe(false);
    expect(P.payable(plan({ periodsPaid: 1 }), NOW)).toBe(false);
    expect(P.payable(plan({ status: "cancelled" }), NOW)).toBe(false);
    expect(P.payable(null, NOW)).toBe(false);
  });
});

describe("references", () => {
  it("names the plan and period", () => {
    expect(P.paymentReference("Q-2026-0007", 1, 1)).toMatch(
      /^Q-2026-0007-M1-1-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/,
    );
    expect(P.periodInvoiceNumber("Q-2026-0007", 2, 3)).toBe("Q-2026-0007-M2-3");
  });
});

describe("cardFromTransaction", () => {
  const tx = (over = {}) => ({
    channel: "card",
    customer: { email: "ama@example.com" },
    authorization: {
      authorization_code: "AUTH_abc123",
      signature: "SIG_xyz",
      reusable: true,
      card_type: "visa ",
      brand: "visa",
      last4: "4081",
      exp_month: "12",
      exp_year: "2030",
    },
    ...over,
  });

  it("keeps a reusable card's details and authorization", () => {
    expect(P.cardFromTransaction(tx())).toEqual({
      reusable: true,
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
      auth: { code: "AUTH_abc123", signature: "SIG_xyz", email: "ama@example.com" },
    });
  });

  it("keeps no authorization for mobile money or a card that can't be reused", () => {
    expect(P.cardFromTransaction(tx({ channel: "mobile_money" }))).toMatchObject({
      reusable: false,
      auth: null,
    });
    const once = P.cardFromTransaction(
      tx({ authorization: { ...tx().authorization, reusable: false } }),
    );
    expect(once.reusable).toBe(false);
    expect(once.auth).toBeNull();
    expect(P.cardFromTransaction({})).toEqual({ reusable: false, card: null, auth: null });
  });
});

describe("publicPlan", () => {
  it("leaves out the card authorization and the email", () => {
    const shown = P.publicPlan({
      id: "mp-1",
      name: "Care",
      clientEmail: "ama@example.com",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
      cardAuth: { code: "AUTH_abc123", signature: "SIG_xyz", email: "ama@example.com" },
    });
    expect(JSON.stringify(shown)).not.toContain("AUTH_abc123");
    expect(shown).not.toHaveProperty("clientEmail");
    expect(shown.card.last4).toBe("4081");
    expect(P.publicPlan(null)).toBeNull();
  });
});
