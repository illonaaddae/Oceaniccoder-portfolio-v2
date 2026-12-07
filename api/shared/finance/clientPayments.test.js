// @vitest-environment node
// Client payments for the Finance tab: what the site's quotes and invoices say
// the owner is still owed, worked out from the rows as stored.
import { describe, it, expect, vi } from "vitest";

const { clientPaymentsFrom, entryIdFor, createCosmosClientPaymentsSource } =
  await import("./clientPayments.js");

const NOW = new Date("2026-12-07T10:00:00Z");

function quote(overrides = {}) {
  return {
    id: "q1",
    quoteNumber: "Q-2026-0003",
    clientName: "West Africa Wander",
    status: "accepted",
    currency: "GHS",
    totalMinor: 2_000_000,
    respondedAt: "2026-11-22T10:00:00Z",
    schedule: [
      { id: "deposit", label: "Deposit", percent: 60 },
      { id: "balance", label: "Balance", percent: 40 },
    ],
    payState: { due: { balance: "2026-11-29T09:00:00Z" } },
    ...overrides,
  };
}

function stagePayment(stageId, paidAt, overrides = {}) {
  return {
    id: `p-${stageId}`,
    kind: "quote",
    status: "success",
    quoteNumber: "Q-2026-0003",
    stageId,
    paidAt,
    ...overrides,
  };
}

function invoice(overrides = {}) {
  return {
    id: "i1",
    invoiceNumber: "INV-2026-0007",
    clientName: "Ama",
    status: "sent",
    currency: "GHS",
    total: 1500.5,
    dueDate: "2026-12-20",
    updatedAt: "2026-12-10T08:00:00Z",
    ...overrides,
  };
}

const paid = [stagePayment("deposit", "2026-11-23T12:00:00Z")];

describe("clientPaymentsFrom: quote stages", () => {
  it("lists the unpaid stages of an accepted quote", () => {
    const items = clientPaymentsFrom({ quotes: [quote()], payments: paid, invoices: [] }, NOW);
    expect(items.filter((i) => !i.paidOn)).toEqual([
      {
        linkKey: "stage:q1:balance",
        link: { type: "stage", quoteId: "q1", stageId: "balance", quoteNumber: "Q-2026-0003" },
        source: "West Africa Wander · Q-2026-0003 Balance",
        currency: "GHS",
        amountMinor: 800_000,
        dueOn: "2026-11-29",
        paidOn: "",
        cancelled: false,
      },
    ]);
  });

  it("gives a later stage no date", () => {
    const items = clientPaymentsFrom(
      { quotes: [quote({ payState: { due: {} } })], payments: paid, invoices: [] },
      NOW,
    );
    expect(items.filter((i) => !i.paidOn).map((i) => [i.linkKey, i.dueOn])).toEqual([
      ["stage:q1:balance", ""],
    ]);
  });

  it("dates the first stage from when the quote was accepted", () => {
    const items = clientPaymentsFrom({ quotes: [quote()], payments: [], invoices: [] }, NOW);
    expect(items.map((i) => [i.linkKey, i.dueOn, i.amountMinor])).toEqual([
      ["stage:q1:deposit", "2026-11-22", 1_200_000],
      ["stage:q1:balance", "2026-11-29", 800_000],
    ]);
  });

  it("reports the paid date of a paid stage", () => {
    const all = clientPaymentsFrom(
      {
        quotes: [quote()],
        payments: [...paid, stagePayment("balance", "2026-12-02T15:30:00Z")],
        invoices: [],
      },
      NOW,
    );
    expect(all.find((i) => i.linkKey === "stage:q1:balance").paidOn).toBe("2026-12-02");
    expect(all.find((i) => i.linkKey === "stage:q1:deposit").paidOn).toBe("2026-11-23");
  });

  it("ignores another quote's payments and failed payments", () => {
    const items = clientPaymentsFrom(
      {
        quotes: [quote()],
        payments: [
          stagePayment("deposit", "2026-11-23T12:00:00Z", { quoteNumber: "Q-2026-0009" }),
          stagePayment("balance", "2026-11-30T12:00:00Z", { status: "failed" }),
        ],
        invoices: [],
      },
      NOW,
    );
    expect(items.every((i) => i.paidOn === "")).toBe(true);
  });

  it("flags the stages of a cancelled quote", () => {
    const items = clientPaymentsFrom(
      { quotes: [quote({ status: "cancelled" })], payments: paid, invoices: [] },
      NOW,
    );
    const balance = items.find((i) => i.linkKey === "stage:q1:balance");
    expect(balance.cancelled).toBe(true);
  });

  it("skips drafts, sent, declined and expired quotes", () => {
    const quotes = ["draft", "sent", "declined", "expired"].map((status, n) =>
      quote({ id: `q${n + 2}`, status }),
    );
    expect(clientPaymentsFrom({ quotes, payments: [], invoices: [] }, NOW)).toEqual([]);
  });

  it("keeps USD as USD", () => {
    const items = clientPaymentsFrom(
      { quotes: [quote({ currency: "USD", totalMinor: 100_000 })], payments: paid, invoices: [] },
      NOW,
    );
    expect(items.find((i) => i.linkKey === "stage:q1:balance")).toMatchObject({
      currency: "USD",
      amountMinor: 40_000,
    });
  });
});

describe("clientPaymentsFrom: invoices", () => {
  it("lists sent standalone invoices", () => {
    const items = clientPaymentsFrom({ quotes: [], payments: [], invoices: [invoice()] }, NOW);
    expect(items).toEqual([
      {
        linkKey: "invoice:i1",
        link: { type: "invoice", invoiceId: "i1", invoiceNumber: "INV-2026-0007" },
        source: "Ama · INV-2026-0007",
        currency: "GHS",
        amountMinor: 150_050,
        dueOn: "2026-12-20",
        paidOn: "",
        cancelled: false,
      },
    ]);
  });

  it("marks a paid invoice with its payment date", () => {
    const withRow = clientPaymentsFrom(
      {
        quotes: [],
        payments: [
          {
            // The webhook writes invoice payment rows with no kind.
            id: "p9",
            status: "success",
            invoiceNumber: "INV-2026-0007",
            paidAt: "2026-12-21T09:00:00Z",
          },
        ],
        invoices: [invoice({ status: "paid" })],
      },
      NOW,
    );
    const withoutRow = clientPaymentsFrom(
      { quotes: [], payments: [], invoices: [invoice({ status: "paid" })] },
      NOW,
    );
    expect(withRow[0].paidOn).toBe("2026-12-21");
    expect(withoutRow[0].paidOn).toBe("2026-12-10");
  });

  it("never reads a paid invoice with no dates as unpaid", () => {
    const items = clientPaymentsFrom(
      { quotes: [], payments: [], invoices: [invoice({ status: "paid", updatedAt: undefined })] },
      NOW,
    );
    expect(items[0].paidOn).toBe("2026-12-07");
  });

  it("skips quote-stage invoices, drafts and other currencies", () => {
    const invoices = [
      invoice({ id: "i2", invoiceNumber: "Q-2026-0003-INV-2" }),
      invoice({ id: "i3", status: "draft" }),
      invoice({ id: "i5", currency: "EUR" }),
    ];
    expect(clientPaymentsFrom({ quotes: [], payments: [], invoices }, NOW)).toEqual([]);
  });

  it("flags an archived unpaid invoice as cancelled", () => {
    const items = clientPaymentsFrom(
      { quotes: [], payments: [], invoices: [invoice({ archivedAt: "2026-12-01T00:00:00Z" })] },
      NOW,
    );
    expect(items[0]).toMatchObject({ linkKey: "invoice:i1", cancelled: true, paidOn: "" });
  });

  it("treats an invoice with no currency as cedis", () => {
    const items = clientPaymentsFrom(
      { quotes: [], payments: [], invoices: [invoice({ currency: undefined })] },
      NOW,
    );
    expect(items[0]).toMatchObject({ currency: "GHS", amountMinor: 150_050 });
  });

  const row = (id, amount, paidAt, fields = {}) => ({
    id,
    status: "success",
    invoiceNumber: "INV-2026-0007",
    currency: "GHS",
    amount,
    paidAt,
    ...fields,
  });

  it("brings in only what is left on a part-paid invoice", () => {
    const items = clientPaymentsFrom(
      {
        quotes: [],
        payments: [
          row("p1", 500, "2026-11-20T10:00:00Z"),
          // Another currency or another invoice doesn't count toward this one.
          row("p2", 100, "2026-11-21T10:00:00Z", { currency: "USD" }),
          row("p3", 100, "2026-11-21T10:00:00Z", { invoiceNumber: "INV-2026-0008" }),
        ],
        invoices: [invoice()],
      },
      NOW,
    );
    expect(items[0]).toMatchObject({ amountMinor: 100_050, paidOn: "" });
  });

  it("dates a paid invoice from the payment that settled it", () => {
    const payments = [
      row("p2", 1000.5, "2026-12-15T10:00:00Z"),
      row("p1", 500, "2026-11-20T10:00:00Z"),
    ];
    for (const order of [payments, [...payments].reverse()]) {
      const items = clientPaymentsFrom(
        { quotes: [], payments: order, invoices: [invoice({ status: "paid" })] },
        NOW,
      );
      expect(items[0].paidOn).toBe("2026-12-15");
    }
  });

  it("reads a sent invoice its payments have covered as paid", () => {
    const items = clientPaymentsFrom(
      { quotes: [], payments: [row("p1", 1500.5, "2026-12-03T10:00:00Z")], invoices: [invoice()] },
      NOW,
    );
    expect(items[0].paidOn).toBe("2026-12-03");
  });

  it("takes a date-time due date as its date, and none as no date", () => {
    const items = clientPaymentsFrom(
      {
        quotes: [],
        payments: [],
        invoices: [
          invoice({ dueDate: "2026-12-20T00:00:00.000Z" }),
          invoice({ id: "i2", dueDate: undefined }),
        ],
      },
      NOW,
    );
    expect(items.map((i) => i.dueOn)).toEqual(["2026-12-20", ""]);
  });
});

describe("entryIdFor", () => {
  it("gives an id the ledger accepts", () => {
    expect(entryIdFor("stage:q1:balance")).toBe("cp-stage-q1-balance");
    expect(entryIdFor("invoice:i1")).toBe("cp-invoice-i1");
    expect(entryIdFor("stage:6a1f0c9e2b7d4a8c1e3f:balance-2")).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });
});

describe("createCosmosClientPaymentsSource", () => {
  it("reads accepted and cancelled quotes, successful payments and sent or paid invoices", async () => {
    const queries = {};
    const db = {
      container: (name) => ({
        items: {
          query: vi.fn((spec) => {
            queries[name] = spec.query;
            const rows = {
              quotes: [{ ...quote(), schedule: JSON.stringify(quote().schedule), _etag: "x" }],
              payments: paid,
              invoices: [invoice()],
            }[name];
            return { fetchAll: async () => ({ resources: rows }) };
          }),
        },
      }),
    };
    const rows = await createCosmosClientPaymentsSource(db).read();
    expect(rows.quotes[0].schedule).toEqual(quote().schedule);
    expect(rows.quotes[0]._etag).toBeUndefined();
    expect(rows.payments).toHaveLength(1);
    expect(rows.invoices).toHaveLength(1);
    expect(queries.quotes).toMatch(/accepted/);
    expect(queries.quotes).toMatch(/cancelled/);
    expect(queries.payments).toMatch(/success/);
    expect(queries.payments).not.toMatch(/kind = 'invoice'/);
    expect(queries.invoices).toMatch(/sent/);
  });
});
