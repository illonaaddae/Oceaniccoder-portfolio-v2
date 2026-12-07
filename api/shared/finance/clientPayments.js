// Client payments for the Finance tab: the money the site's quotes and
// invoices say the owner is owed, read from the `portfolio` database. Read
// only: Finance never writes to quotes, payments or invoices.
//
// What counts:
//   - every stage of an accepted quote (a cancelled one too, flagged, so the
//     Finance entries it made can be cancelled), with the date it became due
//     ("" for a later stage not yet due) and the date it was paid ("" if not);
//   - sent or paid standalone invoices. Quote-stage invoice numbers
//     (Q-YYYY-NNNN-INV-n) are the same money as the stage, so they are skipped.
// Amounts are in the quote's or invoice's own currency; only GHS and USD are
// issued by the site.

const { stageStates } = require("../quotes/model");
const { toQuote } = require("../quotes/repo.cosmos");
const { withoutSystemFields } = require("../cosmosRows");

const CURRENCIES = new Set(["GHS", "USD"]);

/** "2026-11-29T09:00:00Z" or "2026-11-29" → "2026-11-29"; anything else → "". */
function dayOf(value) {
  if (typeof value !== "string") return "";
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

function stagePayments(quoteNumber, payments) {
  return payments.filter(
    (p) => p.kind === "quote" && p.status === "success" && p.quoteNumber === quoteNumber,
  );
}

function fromQuote(quote, payments, nowMs) {
  if (quote.status !== "accepted" && quote.status !== "cancelled") return [];
  if (!CURRENCIES.has(quote.currency)) return [];
  const cancelled = quote.status === "cancelled";
  // A cancelled quote has no due stages of its own; its stages are read as
  // if it were still accepted, so their links match the entries made before.
  const asAccepted = cancelled ? { ...quote, status: "accepted" } : quote;
  return stageStates(asAccepted, stagePayments(quote.quoteNumber, payments), nowMs).map(
    (stage) => ({
      linkKey: `stage:${quote.id}:${stage.id}`,
      link: { type: "stage", quoteId: quote.id, stageId: stage.id, quoteNumber: quote.quoteNumber },
      source: `${quote.clientName} · ${quote.quoteNumber} ${stage.label}`,
      currency: quote.currency,
      amountMinor: stage.amountMinor,
      dueOn: stage.state === "later" ? "" : dayOf(stage.dueAt),
      paidOn: stage.state === "paid" ? dayOf(stage.paidAt) : "",
      cancelled,
    }),
  );
}

/** A payment row's amount in minor units (rows from Appwrite hold major `amount`). */
function rowMinor(p) {
  return Number.isInteger(p.amountMinor) ? p.amountMinor : Math.round(Number(p.amount || 0) * 100);
}

/**
 * A standalone invoice, by the same rules as the Invoices view's balance: an
 * invoice with no currency is in cedis; what is left is the total less its
 * successful payments in its currency; it is paid when marked paid or when
 * those payments cover it, on the day of the latest one. An archived invoice
 * not yet paid is flagged cancelled, so its Finance entry stops counting.
 */
function fromInvoice(invoice, payments, now) {
  if (invoice.status !== "sent" && invoice.status !== "paid") return null;
  if (typeof invoice.invoiceNumber !== "string" || invoice.invoiceNumber.startsWith("Q-"))
    return null;
  const currency = invoice.currency || "GHS";
  if (!CURRENCIES.has(currency)) return null;
  const totalMinor = Math.round(Number(invoice.total) * 100);
  if (!Number.isFinite(totalMinor) || totalMinor <= 0) return null;
  // Invoice payment rows carry the invoice number but no kind.
  const rows = payments.filter(
    (p) =>
      p.status === "success" &&
      p.invoiceNumber === invoice.invoiceNumber &&
      (p.currency || "GHS") === currency,
  );
  const paidMinor = rows.reduce((sum, p) => sum + rowMinor(p), 0);
  const lastPaidOn = rows
    .map((p) => dayOf(p.paidAt))
    .filter(Boolean)
    .sort()
    .at(-1);
  const paid = invoice.status === "paid" || paidMinor >= totalMinor;
  // Paid is paid: with no date to read, today stands in rather than "".
  const paidOn = paid ? lastPaidOn || dayOf(invoice.updatedAt) || dayOf(now.toISOString()) : "";
  return {
    linkKey: `invoice:${invoice.id}`,
    link: { type: "invoice", invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber },
    source: `${invoice.clientName} · ${invoice.invoiceNumber}`,
    currency,
    amountMinor: paid ? totalMinor : totalMinor - paidMinor,
    dueOn: dayOf(invoice.dueDate),
    paidOn,
    cancelled: !paid && Boolean(invoice.archivedAt),
  };
}

/** Every client payment the site knows about, unpaid or paid. */
function clientPaymentsFrom({ quotes, payments, invoices }, now) {
  const nowMs = now.getTime();
  return [
    ...quotes.flatMap((q) => fromQuote(q, payments, nowMs)),
    ...invoices.map((i) => fromInvoice(i, payments, now)).filter(Boolean),
  ];
}

/** The Finance entry id for a link: fixed, so two syncs can't create it twice. */
function entryIdFor(linkKey) {
  return `cp-${linkKey.replaceAll(":", "-")}`;
}

async function queryAll(container, query) {
  const { resources } = await container.items.query({ query }).fetchAll();
  return resources;
}

/** Reads the rows clientPaymentsFrom needs from the `portfolio` database. */
function createCosmosClientPaymentsSource(db) {
  return {
    async read() {
      const [quotes, payments, invoices] = await Promise.all([
        queryAll(
          db.container("quotes"),
          "SELECT * FROM c WHERE c.status IN ('accepted', 'cancelled')",
        ),
        queryAll(db.container("payments"), "SELECT * FROM c WHERE c.status = 'success'"),
        queryAll(db.container("invoices"), "SELECT * FROM c WHERE c.status IN ('sent', 'paid')"),
      ]);
      return {
        quotes: quotes.map(toQuote),
        payments: payments.map(withoutSystemFields),
        invoices: invoices.map(withoutSystemFields),
      };
    },
  };
}

module.exports = { clientPaymentsFrom, entryIdFor, createCosmosClientPaymentsSource };
