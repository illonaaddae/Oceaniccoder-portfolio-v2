import { describe, expect, it } from "vitest";
import type { Invoice } from "@/types";
import type { Payment } from "@/services/api/payments";
import type { QuoteSummary } from "@/types/quote";
import type { Booking } from "@/services/api/bookings";
import {
  expiringQuotes,
  greeting,
  invoiceSummary,
  needsYou,
  paidByMonth,
  paidThisMonth,
  quotesWaiting,
  upcomingBookings,
} from "./pipeline";

// 13 Dec 2026, 18:30 in Accra (UTC+0 all year).
const NOW = new Date("2026-12-13T18:30:00Z");

const quote = (over: Partial<QuoteSummary>): QuoteSummary => ({
  id: "q",
  quoteNumber: "Q-1",
  title: "Site",
  clientName: "Ama",
  status: "sent",
  currency: "GHS",
  totalMinor: 100_000,
  paidMinor: 0,
  complete: false,
  nextDue: null,
  sentAt: "2026-12-01T00:00:00Z",
  viewedAt: null,
  updatedAt: null,
  ...over,
});

const invoice = (over: Partial<Invoice>): Invoice => ({
  $id: "i",
  invoiceNumber: "INV-1",
  clientName: "Kofi",
  clientEmail: "k@example.com",
  items: "[]",
  currency: "GHS",
  subtotal: 500,
  tax: 0,
  total: 500,
  status: "sent",
  ...over,
});

const payment = (over: Partial<Payment>): Payment => ({
  $id: "p",
  invoiceNumber: "INV-1",
  clientName: "Kofi",
  clientEmail: "k@example.com",
  amount: 200,
  currency: "GHS",
  method: "momo",
  status: "success",
  paidAt: "2026-12-02T10:00:00Z",
  $createdAt: "2026-12-02T10:00:00Z",
  ...over,
});

const booking = (over: Partial<Booking>): Booking => ({
  $id: "b",
  name: "Esi",
  email: "e@example.com",
  phone: "",
  meetingType: "Discovery call",
  preferredDate: "2026-12-14",
  preferredTime: "10:00",
  timezone: "Africa/Accra",
  message: "",
  status: "pending",
  ...over,
});

describe("greeting", () => {
  it("follows the hour in Accra", () => {
    expect(greeting(new Date("2026-12-13T07:00:00Z"))).toBe("Good morning");
    expect(greeting(new Date("2026-12-13T13:00:00Z"))).toBe("Good afternoon");
    expect(greeting(NOW)).toBe("Good evening");
  });
});

describe("quotesWaiting", () => {
  it("counts quotes sent and not yet answered", () => {
    const quotes = [
      quote({ id: "a", status: "sent" }),
      quote({ id: "b", status: "accepted" }),
      quote({ id: "c", status: "draft" }),
      quote({ id: "d", status: "sent" }),
    ];
    expect(quotesWaiting(quotes)).toBe(2);
  });
});

describe("invoiceSummary", () => {
  it("adds one-off and quote stage invoices, per currency, as the Invoices tab does", () => {
    const k = invoiceSummary(
      [
        invoice({ $id: "a", total: 500, dueDate: "2026-12-01" }), // overdue
        invoice({ $id: "b", total: 300, dueDate: "2026-12-20" }), // due
        invoice({ $id: "c", total: 900, status: "paid" }),
        invoice({ $id: "d", total: 700, status: "draft" }), // not sent: counts nowhere
        invoice({ $id: "e", total: 50, currency: "USD", archivedAt: "2026-12-05T00:00:00Z" }),
      ],
      [
        quote({
          currency: "USD",
          invoices: [
            {
              stageId: "s1",
              invoiceNumber: "Q-1-1",
              label: "Deposit",
              percent: 50,
              amountMinor: 40_000,
              state: "due",
              dueBy: "2026-12-30",
              overdue: false,
              paidAt: null,
            },
          ],
        }),
      ],
      NOW,
    );
    expect(k.outstandingCount).toBe(3);
    expect(k.outstanding).toEqual([
      { currency: "GHS", amount: 800 },
      { currency: "USD", amount: 400 },
    ]);
    expect(k.overdueCount).toBe(1);
    expect(k.overdue).toEqual([{ currency: "GHS", amount: 500 }]);
  });
});

describe("paidThisMonth", () => {
  it("sums successful payments received this calendar month, per currency", () => {
    const totals = paidThisMonth(
      [
        payment({ $id: "a", amount: 200 }),
        payment({ $id: "b", amount: 100, currency: "USD" }),
        payment({ $id: "c", amount: 999, paidAt: "2026-11-30T10:00:00Z" }),
        payment({ $id: "d", amount: 999, status: "failed" }),
      ],
      NOW,
    );
    expect(totals).toEqual([
      { currency: "GHS", amount: 200 },
      { currency: "USD", amount: 100 },
    ]);
  });
});

describe("upcomingBookings", () => {
  it("keeps today and later, not cancelled, soonest first", () => {
    const list = upcomingBookings(
      [
        booking({ $id: "late", preferredDate: "2026-12-20", preferredTime: "09:00" }),
        booking({ $id: "past", preferredDate: "2026-12-12" }),
        booking({ $id: "today", preferredDate: "2026-12-13", preferredTime: "20:00" }),
        booking({ $id: "gone", preferredDate: "2026-12-15", status: "cancelled" }),
        booking({ $id: "soon", preferredDate: "2026-12-14", preferredTime: "11:00" }),
        booking({ $id: "bad", preferredDate: "next week" }),
      ],
      NOW,
    );
    expect(list.map((b) => b.$id)).toEqual(["today", "soon", "late"]);
  });

  it("stops at the limit", () => {
    const many = Array.from({ length: 9 }, (_, i) => booking({ $id: String(i) }));
    expect(upcomingBookings(many, NOW, 4)).toHaveLength(4);
  });
});

describe("needsYou", () => {
  it("puts overdue money first, then bookings, briefs, messages and comments", () => {
    const items = needsYou({
      waiting: { bookings: 2, "client-work": 1, messages: 3, comments: 1 },
      overdueCount: 2,
      overdue: [{ currency: "GHS", amount: 1200 }],
      expiring: [],
    });
    expect(items.map((i) => [i.tone, i.tab, i.text])).toEqual([
      ["danger", "invoices", "2 invoices overdue, GHS 1,200.00"],
      ["warn", "bookings", "2 bookings to confirm"],
      ["info", "client-work", "1 new brief"],
      ["info", "messages", "3 new messages"],
      ["info", "comments", "1 comment to approve"],
    ]);
  });

  it("names quotes that expire within three days", () => {
    const items = needsYou({
      waiting: {},
      overdueCount: 0,
      overdue: [],
      expiring: sampleExpiring(),
    });
    expect(items).toEqual([
      { id: "expiring-q2", tone: "warn", tab: "quotes", text: "Q-2 for Ama expires tomorrow" },
    ]);
  });

  it("is empty when nothing waits", () => {
    expect(needsYou({ waiting: {}, overdueCount: 0, overdue: [], expiring: [] })).toEqual([]);
  });
});

function sampleExpiring() {
  return expiringQuotes(
    [
      quote({ id: "q2", quoteNumber: "Q-2", validUntil: "2026-12-14" }),
      quote({ id: "q3", quoteNumber: "Q-3", validUntil: "2026-12-30" }),
      quote({ id: "q4", quoteNumber: "Q-4", validUntil: "2026-12-14", status: "accepted" }),
      quote({ id: "q5", quoteNumber: "Q-5", validUntil: "2026-12-10" }),
    ],
    NOW,
  );
}

describe("paidByMonth", () => {
  it("gives the last six months, oldest first, for the currency paid most often", () => {
    const trend = paidByMonth(
      [
        payment({ $id: "a", amount: 200 }),
        payment({ $id: "b", amount: 50, paidAt: "2026-12-10T10:00:00Z" }),
        payment({ $id: "c", amount: 300, paidAt: "2026-10-05T10:00:00Z" }),
        payment({ $id: "d", amount: 400, paidAt: "2026-06-30T10:00:00Z" }),
        payment({ $id: "e", amount: 999, currency: "USD" }),
        payment({ $id: "f", amount: 999, status: "failed" }),
      ],
      NOW,
    );
    expect(trend).toEqual({
      currency: "GHS",
      months: [
        { month: "2026-07", amount: 0 },
        { month: "2026-08", amount: 0 },
        { month: "2026-09", amount: 0 },
        { month: "2026-10", amount: 300 },
        { month: "2026-11", amount: 0 },
        { month: "2026-12", amount: 250 },
      ],
    });
  });

  it("crosses the year back to January", () => {
    const trend = paidByMonth(
      [payment({ paidAt: "2027-01-03T10:00:00Z" })],
      new Date("2027-01-04T09:00:00Z"),
      3,
    );
    expect(trend?.months.map((m) => m.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(trend?.months[2].amount).toBe(200);
  });

  it("is null when nothing was ever paid", () => {
    expect(paidByMonth([payment({ status: "failed" })], NOW)).toBeNull();
    expect(paidByMonth([], NOW)).toBeNull();
  });
});
