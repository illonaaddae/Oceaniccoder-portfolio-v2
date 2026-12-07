// The quote repo on Cosmos DB. fakes.js mirrors its methods, arguments and
// return shapes, and contract.test.js runs the same checks against fakes.js
// and this file.
//
// How it works underneath, which callers can't see:
//   - Updates read, merge and replace with an IfMatch etag, retrying when
//     another writer got in between. (Patch would avoid the read, but allows
//     only 10 operations per request.)
//   - Unique keys only apply inside one partition, and quotes are partitioned
//     by id, so a quote number is reserved through a lock row instead of a
//     unique index (shared/numbering.js).
//   - A payment with a Paystack reference gets an id derived from it, so a
//     second row for the same reference fails with 409. Rows imported from
//     Appwrite keep their old ids and are found by query.
//   - JSON fields are written as JSON. Rows imported from Appwrite hold them
//     as strings; reads accept both.

const { newId } = require("../cosmos");
const { paymentIdFor } = require("../tokens");
const { withoutSystemFields, readById, updateWith } = require("../cosmosRows");
const { createWithNextNumber } = require("../numbering");
const { quoteNumber } = require("./model");

const QUOTES = "quotes";
const PAYMENTS = "payments";
const INQUIRIES = "project_inquiries";
const INVOICES = "invoices";

// Filled in on every read when missing or null.
const JSON_FIELDS = {
  items: [],
  schedule: [],
  payState: { due: {} },
  highlights: [],
  runningCosts: [],
  optionalItems: [],
  extras: {},
};
const SKIP_ON_WRITE = new Set(["id", "createdAt", "updatedAt"]);

function parse(raw, fallback) {
  if (raw === null || raw === undefined || raw === "") return structuredClone(fallback);
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return structuredClone(fallback);
  }
}

function toQuote(doc) {
  if (!doc) return null;
  const q = withoutSystemFields(doc);
  for (const [key, fallback] of Object.entries(JSON_FIELDS)) q[key] = parse(doc[key], fallback);
  return q;
}

function toPayment(doc) {
  if (!doc) return null;
  const amountMinor = Number.isInteger(doc.amountMinor)
    ? doc.amountMinor
    : Math.round(Number(doc.amount || 0) * 100);
  return { ...withoutSystemFields(doc), amountMinor };
}

function toInvoice(doc) {
  return doc ? withoutSystemFields(doc) : null;
}

// Id fields and `$` keys are never written. `_` keys are Cosmos system
// fields. An undefined value leaves the field as it is.
function cleanPatch(patch) {
  const out = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (key.startsWith("$") || key.startsWith("_") || SKIP_ON_WRITE.has(key)) continue;
    if (value !== undefined) out[key] = value;
  }
  return out;
}

async function queryAll(container, query, parameters = []) {
  const { resources } = await container.items.query({ query, parameters }).fetchAll();
  return resources;
}

// Newest first by createdAt, sorted here rather than with ORDER BY: Cosmos
// leaves out items that lack the ORDER BY field, and every row must show.
function newestFirst(rows) {
  const key = (row) => String(row.createdAt || "");
  return rows.sort((a, b) => (key(a) > key(b) ? -1 : key(a) < key(b) ? 1 : 0));
}

// Merge the patch into the row with an etag-checked replace. Returns the row
// as stored. Throws 404 for a missing row.
async function mergeAndReplace(container, id, patch) {
  const changes = cleanPatch(patch);
  const { doc } = await updateWith(container, id, () => changes);
  return doc;
}

function createCosmosQuoteRepo(db, { locks } = {}) {
  if (!locks) throw new Error("createCosmosQuoteRepo needs locks to reserve quote numbers");
  const quotes = db.container(QUOTES);
  const payments = db.container(PAYMENTS);
  const invoices = db.container(INVOICES);
  const inquiries = db.container(INQUIRIES);

  return {
    async get(id) {
      return toQuote(await readById(quotes, id));
    },

    async findByTokenHash(hash) {
      const [row] = await queryAll(quotes, "SELECT TOP 1 * FROM c WHERE c.tokenHash = @hash", [
        { name: "@hash", value: hash },
      ]);
      return toQuote(row);
    },

    // Every quote, newest first.
    async list() {
      return newestFirst(await queryAll(quotes, "SELECT * FROM c")).map(toQuote);
    },

    // Numbers are sequential per year. Each number is reserved with a lock
    // before the quote is written, so two admins creating at once get
    // different numbers; a taken number moves on to the next one.
    async create(fields, year = new Date().getFullYear()) {
      const quote = await createWithNextNumber(quotes, locks, {
        field: "quoteNumber",
        prefix: `Q-${year}-`,
        format: (seq) => quoteNumber(year, seq),
        label: "quote number",
        build: (number) => {
          const now = new Date().toISOString();
          return {
            ...cleanPatch(fields),
            id: newId(),
            quoteNumber: number,
            createdAt: now,
            updatedAt: now,
          };
        },
      });
      return toQuote(quote);
    },

    // Accepted quotes whose maintenance offer hasn't gone out yet (the field
    // missing or null). The caller checks the rest.
    async listMaintenanceCandidates() {
      const rows = await queryAll(
        quotes,
        "SELECT * FROM c WHERE c.status = @status AND (NOT IS_DEFINED(c.maintenanceOfferSentAt) OR IS_NULL(c.maintenanceOfferSentAt))",
        [{ name: "@status", value: "accepted" }],
      );
      return newestFirst(rows).slice(0, 500).map(toQuote);
    },

    // Quotes whose maintenance plan the daily billing run looks at.
    async listOpenPlans() {
      const rows = await queryAll(
        quotes,
        "SELECT * FROM c WHERE IS_DEFINED(c.maintenancePlan) AND ARRAY_CONTAINS(@open, c.maintenancePlan.status)",
        [{ name: "@open", value: ["scheduled", "active", "overdue"] }],
      );
      return newestFirst(rows).map(toQuote);
    },

    // Every quote with a current or past maintenance plan (the admin tab).
    async listPlanQuotes() {
      const rows = await queryAll(
        quotes,
        "SELECT * FROM c WHERE (IS_DEFINED(c.maintenancePlan) AND NOT IS_NULL(c.maintenancePlan)) OR ARRAY_LENGTH(c.pastMaintenancePlans) > 0",
      );
      return newestFirst(rows).map(toQuote);
    },

    async update(id, patch) {
      return toQuote(await mergeAndReplace(quotes, id, patch));
    },

    // Read, decide and write on the quote's etag, retried on a lost race, so
    // a decision such as "no plan yet" holds when the write lands. decide
    // gets the quote as read and returns a patch, or null to write nothing.
    async updateWith(id, decide) {
      const { doc, changed } = await updateWith(quotes, id, (current) => {
        const patch = decide(toQuote(current));
        return patch ? cleanPatch(patch) : null;
      });
      return { quote: toQuote(doc), changed };
    },

    async listPayments(qn) {
      const rows = await queryAll(payments, "SELECT * FROM c WHERE c.quoteNumber = @qn", [
        { name: "@qn", value: qn },
      ]);
      return newestFirst(rows).slice(0, 100).map(toPayment);
    },

    // Every quote payment row, newest first.
    async listQuotePayments() {
      const rows = await queryAll(payments, "SELECT * FROM c WHERE c.kind = @kind", [
        { name: "@kind", value: "quote" },
      ]);
      return newestFirst(rows).map(toPayment);
    },

    // Payment rows recorded against one invoice number. A missing number is
    // refused with a 400 instead of matching every unnumbered row.
    async listInvoicePayments(invoiceNumber) {
      if (invoiceNumber === undefined || invoiceNumber === null)
        throw Object.assign(new Error("Invalid query: Value must not be empty"), { code: 400 });
      const rows = await queryAll(payments, "SELECT * FROM c WHERE c.invoiceNumber = @number", [
        { name: "@number", value: invoiceNumber },
      ]);
      return newestFirst(rows).slice(0, 100).map(toPayment);
    },

    // New rows sit at the id derived from the reference; rows imported from
    // Appwrite keep their old ids, so fall back to a query.
    async findPaymentByReference(reference) {
      if (typeof reference !== "string" || !reference) return null;
      const direct = await readById(payments, paymentIdFor(reference));
      if (direct && direct.paystackReference === reference) return toPayment(direct);
      const [row] = await queryAll(
        payments,
        "SELECT TOP 1 * FROM c WHERE c.paystackReference = @reference",
        [{ name: "@reference", value: reference }],
      );
      return toPayment(row);
    },

    async getPayment(id) {
      return toPayment(await readById(payments, id));
    },

    // A second row for the same Paystack reference fails with code 409.
    async createPayment(fields) {
      const reference = fields && fields.paystackReference;
      const now = new Date().toISOString();
      const { resource } = await payments.items.create({
        ...cleanPatch(fields),
        id: typeof reference === "string" && reference ? paymentIdFor(reference) : newId(),
        createdAt: now,
        updatedAt: now,
      });
      return toPayment(resource);
    },

    async updatePayment(id, patch) {
      return toPayment(await mergeAndReplace(payments, id, patch));
    },

    async getInvoice(id) {
      return toInvoice(await readById(invoices, id));
    },

    async updateInvoice(id, patch) {
      return toInvoice(await mergeAndReplace(invoices, id, patch));
    },

    // Best effort: the inquiry may have been deleted, and that must not fail
    // a quote action.
    async setInquiryStatus(id, status) {
      if (!id) return;
      try {
        await mergeAndReplace(inquiries, id, { status });
      } catch {
        /* see comment above */
      }
    },
  };
}

// paymentIdFor lives in shared/tokens.js. It is re-exported here because
// the cutover tooling (scripts/lib/reconcile.mjs and its tests, on another
// branch) imports it from this file.
module.exports = { createCosmosQuoteRepo, paymentIdFor, toQuote };
