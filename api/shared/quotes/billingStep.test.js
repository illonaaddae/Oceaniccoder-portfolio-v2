// @vitest-environment node
import { describe, it, expect } from "vitest";

const P = await import("./maintenancePlan.js");

const plan = (over = {}) => ({
  id: "mp-abc",
  seq: 1,
  name: "Care",
  period: "month",
  amountMinor: 40000,
  currency: "GHS",
  method: "card",
  status: "active",
  startsOn: "2027-01-10",
  periodsPaid: 1,
  paidThrough: "2027-02-10",
  card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
  cardAuth: { code: "AUTH_x", signature: "S", email: "k@example.com" },
  cancelAt: null,
  dunning: null,
  invoicedPeriod: null,
  ...over,
});
const invoicePlan = (over = {}) => plan({ method: "invoice", card: null, cardAuth: null, ...over });
const step = (p, today) => P.billingStep(p, today);

describe("billingStep", () => {
  it("does nothing for a plan that isn't open", () => {
    expect(step(plan({ status: "cancelled" }), "2027-03-01")).toBeNull();
    expect(step(plan({ status: "stopped" }), "2027-03-01")).toBeNull();
    expect(step(null, "2027-03-01")).toBeNull();
  });

  it("ends a cancelled plan on its cancel date, before any charge", () => {
    const p = plan({ cancelAt: "2027-02-10", cardAuth: null });
    expect(step(p, "2027-02-09")).toBeNull();
    expect(step(p, "2027-02-10")).toEqual({ type: "end" });
  });

  it("asks for the first payment on the start date, not before", () => {
    const p = plan({ status: "scheduled", periodsPaid: 0, paidThrough: null, cardAuth: null });
    expect(step(p, "2027-01-09")).toBeNull();
    expect(step(p, "2027-01-10")).toEqual({ type: "firstPay", period: 1 });
    expect(step(p, "2027-01-12")).toEqual({ type: "firstPay", period: 1 });
  });

  it("reminds on days 3 and 6 after the ask, and stops on day 7", () => {
    const d = (since, reminders) => ({ period: 2, since, reminders });
    const p = (dunning) => plan({ status: "overdue", dunning });
    expect(step(p(d("2027-02-11", 0)), "2027-02-13")).toBeNull();
    expect(step(p(d("2027-02-11", 0)), "2027-02-14")).toEqual({ type: "remind", reminders: 1 });
    expect(step(p(d("2027-02-11", 1)), "2027-02-14")).toBeNull();
    expect(step(p(d("2027-02-11", 1)), "2027-02-17")).toEqual({ type: "remind", reminders: 2 });
    expect(step(p(d("2027-02-11", 2)), "2027-02-17")).toBeNull();
    expect(step(p(d("2027-02-11", 2)), "2027-02-18")).toEqual({ type: "stop" });
  });

  it("sends only the latest reminder after a missed run, and stops a week late at once", () => {
    const p = (since, reminders) =>
      plan({ status: "overdue", dunning: { period: 2, since, reminders } });
    expect(step(p("2027-02-11", 0), "2027-02-17")).toEqual({ type: "remind", reminders: 2 });
    expect(step(p("2027-02-11", 0), "2027-02-20")).toEqual({ type: "stop" });
  });

  it("applies the same reminders to an unpaid first period", () => {
    const p = plan({
      status: "scheduled",
      periodsPaid: 0,
      paidThrough: null,
      dunning: { period: 1, since: "2027-01-10", reminders: 0 },
    });
    expect(step(p, "2027-01-13")).toEqual({ type: "remind", reminders: 1 });
    expect(step(p, "2027-01-17")).toEqual({ type: "stop" });
  });

  it("ignores reminders left from an earlier period", () => {
    const p = plan({ dunning: { period: 1, since: "2027-01-10", reminders: 2 } });
    expect(step(p, "2027-02-09")).toBeNull();
  });

  it("charges a saved card on the due date, and catches up after", () => {
    expect(step(plan(), "2027-02-09")).toBeNull();
    expect(step(plan(), "2027-02-10")).toEqual({ type: "charge", period: 2 });
    expect(step(plan(), "2027-02-14")).toEqual({ type: "charge", period: 2 });
  });

  it("invoices 3 days before the due date, then misses the day after it", () => {
    expect(step(invoicePlan(), "2027-02-06")).toBeNull();
    expect(step(invoicePlan(), "2027-02-07")).toEqual({ type: "invoice", period: 2 });
    const sent = invoicePlan({ invoicedPeriod: 2 });
    expect(step(sent, "2027-02-10")).toBeNull();
    expect(step(sent, "2027-02-11")).toEqual({ type: "missed", period: 2 });
  });

  it("sends a late invoice before calling it missed", () => {
    expect(step(invoicePlan(), "2027-02-12")).toEqual({ type: "invoice", period: 2 });
  });

  it("bills a card plan with no saved card like an invoice", () => {
    const p = plan({ card: null, cardAuth: null });
    expect(step(p, "2027-02-07")).toEqual({ type: "invoice", period: 2 });
  });

  it("bills a yearly plan from its paid-through day", () => {
    const p = plan({ period: "year", paidThrough: "2028-01-10" });
    expect(step(p, "2027-12-31")).toBeNull();
    expect(step(p, "2028-01-10")).toEqual({ type: "charge", period: 2 });
  });
});

describe("plan dates and cards", () => {
  it("adds and counts days across months", () => {
    expect(P.addDays("2027-02-27", 3)).toBe("2027-03-02");
    expect(P.addDays("2027-03-02", -3)).toBe("2027-02-27");
    expect(P.daysBetween("2027-02-27", "2027-03-02")).toBe(3);
  });

  it("knows when a card has expired for a charge date", () => {
    const card = (expMonth, expYear) => ({ brand: "visa", last4: "1", expMonth, expYear });
    expect(P.cardExpired(card("02", "2027"), "2027-02-28")).toBe(false);
    expect(P.cardExpired(card("02", "2027"), "2027-03-01")).toBe(true);
    expect(P.cardExpired(card("1", "27"), "2027-02-01")).toBe(true);
    expect(P.cardExpired(card("", ""), "2027-02-01")).toBe(false);
  });

  it("gives the fixed reference for an automatic charge", () => {
    expect(P.autoReference("mp-abc", 2)).toBe("mnt-mp-abc-2");
  });

  it("gives the day a period starts", () => {
    expect(P.periodStart(plan(), 1)).toBe("2027-01-10");
    expect(P.periodStart(plan(), 3)).toBe("2027-03-10");
  });
});

describe("payable", () => {
  const now = (day) => new Date(`${day}T09:00:00Z`);
  it("lets the client pay the first period from its start date", () => {
    const p = plan({ status: "scheduled", periodsPaid: 0, paidThrough: null });
    expect(P.payable(p, now("2027-01-09"))).toBe(false);
    expect(P.payable(p, now("2027-01-10"))).toBe(true);
  });

  it("lets an invoice plan pay from 3 days before the due date", () => {
    expect(P.payable(invoicePlan(), now("2027-02-06"))).toBe(false);
    expect(P.payable(invoicePlan(), now("2027-02-07"))).toBe(true);
  });

  it("never lets a saved-card plan pay before it is missed", () => {
    expect(P.payable(plan(), now("2027-02-10"))).toBe(false);
    expect(P.payable(plan({ status: "overdue" }), now("2027-02-11"))).toBe(true);
  });

  it("has nothing to pay after cancelling", () => {
    expect(P.payable(invoicePlan({ cancelAt: "2027-02-10" }), now("2027-02-08"))).toBe(false);
  });

  it("treats an overdue plan as open", () => {
    expect(P.OPEN_STATUSES).toEqual(["scheduled", "active", "overdue"]);
  });
});
