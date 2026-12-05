// Pure quote rules: money, payment stages, status moves and numbering.
//
// No I/O, so the functions, the tests and the dashboard editor (through the
// parity test in src/utils/quoteMath.test.ts) all agree on the same numbers.
// Money is always an integer in minor units (pesewas or cents).

const crypto = require("crypto");

const CURRENCIES = ["GHS", "USD"];
const STATUSES = ["draft", "sent", "accepted", "declined", "expired", "cancelled"];

// Which status a quote may move to from each status. "sent → draft" is revise.
const TRANSITIONS = {
  draft: ["sent", "cancelled"],
  sent: ["accepted", "declined", "expired", "cancelled", "draft"],
  accepted: ["cancelled"],
  declined: ["draft"],
  expired: ["draft"],
  cancelled: [],
};

const INVOICE_DUE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_SCHEDULE = [
  { id: "deposit", label: "Deposit", percent: 60 },
  { id: "balance", label: "Balance", percent: 40 },
];

const DEFAULT_TERMS = [
  "- Work starts once the deposit is received.",
  "- The balance is due on delivery, before final files, source code and credentials are handed over.",
  "- This quote covers the scope above. New features or changes are quoted separately.",
  "- Third-party costs (domains, hosting, app store fees, paid APIs) are paid by the client unless listed above.",
  "- Each payment stage is invoiced separately and is due within 7 days of its invoice.",
].join("\n");

const ID_RE = /^[a-z0-9-]{1,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEXT_MAX = 5000;
const TERMS_MAX = 8000;
const LIMITS = {
  highlights: 4,
  highlight: 80,
  discountLabel: 60,
  runningCosts: 12,
  rcService: 60,
  rcPurpose: 120,
  rcCost: 60,
  exclusions: 3000,
  assumptions: 3000,
  nextSteps: 1500,
  optionalTitle: 80,
  optionalItems: 30,
  itemDetail: 600,
  stageNote: 80,
  // extras.needs: the "What I'll need from you" tables.
  needsIntro: 600,
  needsGroups: 8,
  needsGroupTitle: 80,
  needsGroupIntro: 600,
  needsRows: 30,
  needsItem: 240,
  needsDetail: 240,
  needsWhen: 40,
  needsFootnote: 600,
  // extras.maintenance: the "Maintenance and support" section.
  maintenanceFreeDays: 365,
  maintenanceFreeText: 300,
  maintenancePlans: 4,
  maintenancePlanName: 60,
  maintenancePlanIncludes: 600,
  maintenanceNote: 600,
  // The Appwrite `extras` column holds at most this many characters of JSON.
  extras: 100000,
};
const NEEDS_DETAIL_LABELS = ["Used for", "Notes"];
// The offer email goes out this many days before the free period ends.
const MAINTENANCE_LEAD_DAYS = 7;
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

function parseItem(i) {
  return {
    id: str(i && i.id),
    description: str(i && i.description),
    qty: Number(i && i.qty),
    unitMinor: Number(i && i.unitMinor),
    detail: str(i && i.detail),
  };
}

// Checks one line item; error keys are `${key}.<field>`.
function itemErrors(it, key, errors) {
  if (!ID_RE.test(it.id)) errors[`${key}.id`] = "Invalid item id.";
  if (!it.description || it.description.length > 300)
    errors[`${key}.description`] = "Describe the item (up to 300 characters).";
  if (!(it.qty > 0 && it.qty <= 10000)) errors[`${key}.qty`] = "Quantity must be more than 0.";
  if (!Number.isInteger(it.unitMinor) || it.unitMinor < 0 || it.unitMinor > 1e11)
    errors[`${key}.unitMinor`] = "Enter a valid price.";
  if (it.detail.length > LIMITS.itemDetail)
    errors[`${key}.detail`] = `Keep this under ${LIMITS.itemDetail} characters.`;
}

function optionalTotals(optionalItems) {
  return { optionalTotalMinor: (optionalItems || []).reduce((t, i) => t + lineMinor(i), 0) };
}

function canMove(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

function lineMinor(item) {
  return Math.round(Number(item.qty) * Number(item.unitMinor));
}

function computeTotals(items, discountMinor = 0) {
  const subtotalMinor = items.reduce((sum, i) => sum + lineMinor(i), 0);
  const discount = Math.min(Math.max(0, Math.round(Number(discountMinor) || 0)), subtotalMinor);
  return { subtotalMinor, discountMinor: discount, totalMinor: subtotalMinor - discount };
}

function stageAmounts(totalMinor, schedule) {
  let allocated = 0;
  return schedule.map((stage, i) => {
    const last = i === schedule.length - 1;
    const amountMinor = last
      ? totalMinor - allocated
      : Math.floor((totalMinor * stage.percent) / 100);
    allocated += amountMinor;
    return { ...stage, amountMinor };
  });
}

function scheduleError(schedule) {
  if (!Array.isArray(schedule) || schedule.length < 1 || schedule.length > 8) {
    return "Use between 1 and 8 payment stages.";
  }
  const ids = new Set();
  for (const s of schedule) {
    if (!s || !ID_RE.test(s.id) || ids.has(s.id)) return "Each stage needs a unique id.";
    ids.add(s.id);
    if (!s.label || s.label.length > 40) return "Give every stage a name (up to 40 characters).";
    if (!Number.isInteger(s.percent) || s.percent < 1 || s.percent > 100) {
      return "Each stage must be a whole percentage from 1 to 100.";
    }
  }
  const sum = schedule.reduce((t, s) => t + s.percent, 0);
  if (sum !== 100) return `Stages add up to ${sum}%. They must add up to 100%.`;
  return null;
}

function keptRows(list, parse) {
  return (Array.isArray(list) ? list : []).map((raw, index) => ({ row: parse(raw), index }));
}

// extras.needs: grouped tables of what the client must send. Blank rows and
// groups with no title and no rows are dropped; error keys use the row's
// position in the editor (e.g. `needs.groups.0.rows.2.item`). Returns null
// when nothing is left, so an empty editor stores no needs at all.
function parseNeedsTables(raw, errors) {
  const n = raw && typeof raw === "object" ? raw : {};
  const tooLong = (key, value, max) => {
    if (value.length > max) errors[key] = `Keep this under ${max} characters.`;
  };
  const intro = str(n.intro);
  tooLong("needs.intro", intro, LIMITS.needsIntro);

  const groupRows = keptRows(n.groups, (g) => (g && typeof g === "object" ? g : {}));
  if (groupRows.length > LIMITS.needsGroups)
    errors["needs.groups"] = `Use up to ${LIMITS.needsGroups} groups.`;

  const groups = [];
  for (const { row: g, index: gi } of groupRows) {
    const key = `needs.groups.${gi}`;
    const rows = keptRows(g.rows, (r) => ({
      id: str(r && r.id),
      item: str(r && r.item),
      detail: str(r && r.detail),
      when: str(r && r.when),
    })).filter(({ row: r }) => r.item || r.detail || r.when);
    const title = str(g.title);
    if (!title && !rows.length) continue;

    if (!title) errors[`${key}.title`] = "Give this group a title.";
    tooLong(`${key}.title`, title, LIMITS.needsGroupTitle);
    const groupIntro = str(g.intro);
    tooLong(`${key}.intro`, groupIntro, LIMITS.needsGroupIntro);
    const footnote = str(g.footnote);
    tooLong(`${key}.footnote`, footnote, LIMITS.needsFootnote);
    if (rows.length > LIMITS.needsRows)
      errors[`${key}.rows`] = `Use up to ${LIMITS.needsRows} rows in a group.`;
    rows.forEach(({ row: r, index: ri }) => {
      const rk = `${key}.rows.${ri}`;
      if (!r.item || r.item.length > LIMITS.needsItem)
        errors[`${rk}.item`] = `Name the item (up to ${LIMITS.needsItem} characters).`;
      tooLong(`${rk}.detail`, r.detail, LIMITS.needsDetail);
      tooLong(`${rk}.when`, r.when, LIMITS.needsWhen);
    });

    const id = str(g.id);
    groups.push({
      id: ID_RE.test(id) ? id : `group-${gi + 1}`,
      title,
      intro: groupIntro,
      detailLabel: NEEDS_DETAIL_LABELS.includes(g.detailLabel) ? g.detailLabel : "Used for",
      rows: rows.map(({ row: r, index: ri }) => ({
        ...r,
        id: ID_RE.test(r.id) ? r.id : `row-${ri + 1}`,
      })),
      footnote,
    });
  }
  return intro || groups.length ? { intro, groups } : null;
}

const validPrice = (n) => Number.isInteger(n) && n > 0 && n <= 1e11;

/** A price field as a number, or null when blank. */
function priceOrNull(v) {
  return v == null || v === "" ? null : Number(v);
}

/**
 * A plan's prices as { monthlyMinor, yearlyMinor }. Plans saved before
 * yearly prices had one `priceMinor` and a `period`: a monthly one reads as
 * monthly only, a yearly one as yearly only.
 */
function planPrices(p) {
  if (!p || typeof p !== "object") p = {};
  if ("monthlyMinor" in p || "yearlyMinor" in p)
    return { monthlyMinor: priceOrNull(p.monthlyMinor), yearlyMinor: priceOrNull(p.yearlyMinor) };
  const price = priceOrNull(p.priceMinor);
  return p.period === "year"
    ? { monthlyMinor: null, yearlyMinor: price }
    : { monthlyMinor: price, yearlyMinor: null };
}

// extras.maintenance: a free period after launch and up to four optional
// paid plans. Blank plan rows are dropped; error keys use the row's position
// in the editor (e.g. `maintenance.plans.1.monthlyMinor`). Returns null unless
// the section is set (a free period or at least one plan).
function parseMaintenance(raw, errors) {
  if (!raw || typeof raw !== "object") return null;
  const tooLong = (key, value, max) => {
    if (value.length > max) errors[key] = `Keep this under ${max} characters.`;
  };
  const freeDays = raw.freeDays == null || raw.freeDays === "" ? 0 : Number(raw.freeDays);
  if (!Number.isInteger(freeDays) || freeDays < 0 || freeDays > LIMITS.maintenanceFreeDays)
    errors["maintenance.freeDays"] =
      `Use a whole number of days from 0 to ${LIMITS.maintenanceFreeDays}.`;
  const freeText = str(raw.freeText);
  tooLong("maintenance.freeText", freeText, LIMITS.maintenanceFreeText);
  const note = str(raw.note);
  tooLong("maintenance.note", note, LIMITS.maintenanceNote);

  const planRows = keptRows(raw.plans, (p) => ({
    id: str(p && p.id),
    name: str(p && p.name),
    ...planPrices(p || {}),
    includes: str(p && p.includes),
  })).filter(({ row: p }) => p.name || p.monthlyMinor || p.yearlyMinor || p.includes);
  if (planRows.length > LIMITS.maintenancePlans)
    errors["maintenance.plans"] = `Use up to ${LIMITS.maintenancePlans} plans.`;
  const plans = planRows.map(({ row: p, index: i }) => {
    const key = `maintenance.plans.${i}`;
    if (!p.name || p.name.length > LIMITS.maintenancePlanName)
      errors[`${key}.name`] = `Name the plan (up to ${LIMITS.maintenancePlanName} characters).`;
    if (!validPrice(p.monthlyMinor))
      errors[`${key}.monthlyMinor`] = "Enter a monthly price above zero.";
    if (p.yearlyMinor !== null && !validPrice(p.yearlyMinor))
      errors[`${key}.yearlyMinor`] = "Enter a yearly price above zero, or untick yearly.";
    // The terms page promises a year costs less than twelve months.
    else if (
      validPrice(p.monthlyMinor) &&
      p.yearlyMinor !== null &&
      p.yearlyMinor >= 12 * p.monthlyMinor
    )
      errors[`${key}.yearlyMinor`] =
        "Make the yearly price less than 12 monthly payments, or untick yearly.";
    tooLong(`${key}.includes`, p.includes, LIMITS.maintenancePlanIncludes);
    return {
      id: ID_RE.test(p.id) ? p.id : `plan-${i + 1}`,
      name: p.name,
      monthlyMinor: p.monthlyMinor,
      yearlyMinor: p.yearlyMinor,
      includes: p.includes,
    };
  });
  const set = (Number.isInteger(freeDays) && freeDays > 0) || plans.length > 0;
  return set
    ? { freeDays: Number.isInteger(freeDays) ? freeDays : 0, freeText, plans, note }
    : null;
}

// `extras` is one JSON column with one parser per key; unknown keys are dropped.
function parseExtras(raw, errors) {
  const x = raw && typeof raw === "object" ? raw : {};
  const extras = {};
  const needs = parseNeedsTables(x.needs, errors);
  if (needs) extras.needs = needs;
  const maintenance = parseMaintenance(x.maintenance, errors);
  if (maintenance) extras.maintenance = maintenance;
  if (JSON.stringify(extras).length > LIMITS.extras)
    errors.extras = "These tables are too long to save. Shorten some rows.";
  return extras;
}

function validateDraft(input) {
  const d = input || {};
  const errors = {};
  // Blank rows are dropped, but each kept row remembers its position in the
  // editor so field errors point at the row the admin actually typed in.
  const runningCostRows = keptRows(d.runningCosts, (r) => ({
    service: str(r && r.service),
    purpose: str(r && r.purpose),
    cost: str(r && r.cost),
  })).filter(({ row: r }) => r.service || r.purpose || r.cost);
  const optionalRows = keptRows(d.optionalItems, parseItem).filter(
    ({ row: i }) => i.description || i.unitMinor || i.detail,
  );
  const value = {
    clientName: str(d.clientName),
    clientEmail: str(d.clientEmail).toLowerCase(),
    clientPhone: str(d.clientPhone),
    clientCompany: str(d.clientCompany),
    currency: d.currency,
    title: str(d.title),
    overview: str(d.overview),
    scope: str(d.scope),
    timeline: str(d.timeline),
    notes: str(d.notes),
    terms: str(d.terms),
    items: Array.isArray(d.items) ? d.items.map(parseItem) : [],
    discountMinor: Number(d.discountMinor || 0),
    schedule: Array.isArray(d.schedule)
      ? d.schedule.map((s) => ({
          id: str(s && s.id),
          label: str(s && s.label),
          percent: Number(s && s.percent),
          note: str(s && s.note),
        }))
      : [],
    validDays: Number(d.validDays || 14),
    inquiryId: str(d.inquiryId) || null,
    highlights: (Array.isArray(d.highlights) ? d.highlights : []).map(str).filter(Boolean),
    discountLabel: str(d.discountLabel),
    runningCosts: runningCostRows.map((r) => r.row),
    exclusions: str(d.exclusions),
    assumptions: str(d.assumptions),
    nextSteps: str(d.nextSteps),
    optionalTitle: str(d.optionalTitle),
    optionalItems: optionalRows.map((r) => r.row),
    extras: parseExtras(d.extras, errors),
  };

  if (!value.clientName || value.clientName.length > 120) {
    errors.clientName = "Enter the client's name (up to 120 characters).";
  }
  if (value.clientEmail && !EMAIL_RE.test(value.clientEmail))
    errors.clientEmail = "Enter a valid email address.";
  if (value.clientPhone.length > 40)
    errors.clientPhone = "Keep the phone number under 40 characters.";
  if (value.clientCompany.length > 120)
    errors.clientCompany = "Keep the company name under 120 characters.";
  if (!CURRENCIES.includes(value.currency)) errors.currency = "Currency must be GHS or USD.";
  if (!value.title || value.title.length > 160)
    errors.title = "Give the project a title (up to 160 characters).";
  for (const field of ["overview", "scope", "timeline", "notes"]) {
    if (value[field].length > TEXT_MAX) errors[field] = `Keep this under ${TEXT_MAX} characters.`;
  }
  if (value.terms.length > TERMS_MAX)
    errors.terms = `Keep the terms under ${TERMS_MAX} characters.`;

  let itemsOk = true;
  if (value.items.length < 1 || value.items.length > 100) {
    errors.items = "Add between 1 and 100 line items.";
    itemsOk = false;
  } else {
    value.items.forEach((it, i) => {
      itemErrors(it, `items.${i}`, errors);
      if (Object.keys(errors).some((k) => k.startsWith(`items.${i}.`))) itemsOk = false;
    });
  }

  value.schedule.forEach((s, i) => {
    if (s.note.length > LIMITS.stageNote)
      errors[`schedule.${i}.note`] = `Keep this under ${LIMITS.stageNote} characters.`;
  });
  if (value.highlights.length > LIMITS.highlights)
    errors.highlights = `Use up to ${LIMITS.highlights} short facts.`;
  value.highlights.forEach((h, i) => {
    if (h.length > LIMITS.highlight)
      errors[`highlights.${i}`] = `Keep each fact under ${LIMITS.highlight} characters.`;
  });
  if (value.discountLabel.length > LIMITS.discountLabel)
    errors.discountLabel = `Keep the label under ${LIMITS.discountLabel} characters.`;
  if (value.runningCosts.length > LIMITS.runningCosts)
    errors.runningCosts = `Use up to ${LIMITS.runningCosts} rows.`;
  runningCostRows.forEach(({ row: r, index: i }) => {
    if (!r.service || r.service.length > LIMITS.rcService)
      errors[`runningCosts.${i}.service`] = "Name the service (up to 60 characters).";
    if (r.purpose.length > LIMITS.rcPurpose)
      errors[`runningCosts.${i}.purpose`] = "Keep this under 120 characters.";
    if (!r.cost || r.cost.length > LIMITS.rcCost)
      errors[`runningCosts.${i}.cost`] = "Add an estimated cost (up to 60 characters).";
  });
  for (const f of ["exclusions", "assumptions", "nextSteps", "optionalTitle"]) {
    if (value[f].length > LIMITS[f]) errors[f] = `Keep this under ${LIMITS[f]} characters.`;
  }
  if (value.optionalItems.length > LIMITS.optionalItems)
    errors.optionalItems = `Use up to ${LIMITS.optionalItems} optional items.`;
  optionalRows.forEach(({ row, index }) => itemErrors(row, `optionalItems.${index}`, errors));

  if (!Number.isInteger(value.discountMinor) || value.discountMinor < 0) {
    errors.discountMinor = "Enter a valid discount.";
  } else if (itemsOk && value.discountMinor > computeTotals(value.items).subtotalMinor) {
    errors.discountMinor = "The discount can't be more than the subtotal.";
  }

  const sched = scheduleError(value.schedule);
  if (sched) errors.schedule = sched;
  if (!Number.isInteger(value.validDays) || value.validDays < 1 || value.validDays > 90) {
    errors.validDays = "Validity must be 1 to 90 days.";
  }

  return { ok: Object.keys(errors).length === 0, errors, value };
}

function sendError(quote) {
  if (!quote.clientEmail || !EMAIL_RE.test(quote.clientEmail))
    return "Add the client's email address before sending.";
  if (!(quote.totalMinor > 0)) return "The quote total must be more than zero.";
  return null;
}

function quoteNumber(year, seq) {
  return `Q-${year}-${String(seq).padStart(4, "0")}`;
}

function invoiceNumber(qn, index) {
  return `${qn}-INV-${index + 1}`;
}

function paymentReference(qn, index) {
  let suffix = "";
  for (let i = 0; i < 8; i++) suffix += REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)];
  return `${qn}-${index + 1}-${suffix}`;
}

function stageStates(quote, payments, nowMs = Date.now()) {
  const paid = new Map();
  for (const p of payments || []) {
    if (p.status === "success" && p.stageId && !paid.has(p.stageId)) paid.set(p.stageId, p);
  }
  const due = (quote.payState && quote.payState.due) || {};
  const accepted = quote.status === "accepted";

  return stageAmounts(quote.totalMinor, quote.schedule).map((stage, index) => {
    const payment = paid.get(stage.id) || null;
    const isDue = accepted && (index === 0 || Boolean(due[stage.id]));
    const dueAt = isDue ? (index === 0 ? quote.respondedAt || null : due[stage.id]) : null;
    const state = payment ? "paid" : isDue ? "due" : "later";
    const overdue =
      state === "due" && Boolean(dueAt) && nowMs - Date.parse(dueAt) > INVOICE_DUE_DAYS * DAY_MS;
    return {
      ...stage,
      index,
      state,
      dueAt,
      overdue,
      invoiceNumber: invoiceNumber(quote.quoteNumber, index),
      paidAt: payment ? payment.paidAt || null : null,
      reference: payment ? payment.paystackReference || null : null,
    };
  });
}

function paymentSummary(stages) {
  const total = stages.reduce((t, s) => t + s.amountMinor, 0);
  const paidMinor = stages.filter((s) => s.state === "paid").reduce((t, s) => t + s.amountMinor, 0);
  return {
    paidMinor,
    balanceMinor: total - paidMinor,
    complete: stages.length > 0 && stages.every((s) => s.state === "paid"),
    nextDue: stages.find((s) => s.state === "due") || null,
  };
}

/** The maintenance plans stored on a quote (none when the section is unset). */
function maintenancePlans(quote) {
  const m = quote && quote.extras && quote.extras.maintenance;
  return m && Array.isArray(m.plans) ? m.plans : [];
}

/**
 * When the maintenance offer email is due. Only fully paid ("completed")
 * accepted quotes with at least one plan get an offer; anything else is null.
 * Launch is when the last stage was paid; the offer goes out a week before
 * the free period ends (at launch if the free period is a week or less).
 */
function maintenanceOffer(quote, stages) {
  if (!quote || quote.status !== "accepted" || !maintenancePlans(quote).length) return null;
  if (!paymentSummary(stages).complete) return null;
  const paidTimes = stages.map((s) => Date.parse(s.paidAt)).filter((t) => !Number.isNaN(t));
  const launchMs = paidTimes.length ? Math.max(...paidTimes) : NaN;
  const freeDays = Number(quote.extras.maintenance.freeDays) || 0;
  const at = (days) =>
    Number.isNaN(launchMs) ? null : new Date(launchMs + days * DAY_MS).toISOString();
  return {
    launchedAt: at(0),
    freeDays,
    freeEndsAt: at(freeDays),
    dueAt: at(Math.max(freeDays - MAINTENANCE_LEAD_DAYS, 0)),
    sentAt: quote.maintenanceOfferSentAt || null,
  };
}

function isExpired(quote, nowMs = Date.now()) {
  return (
    quote.status === "sent" && Boolean(quote.validUntil) && Date.parse(quote.validUntil) < nowMs
  );
}

// The payments row for a quote stage. `amount` (major units) keeps the
// existing Payments tab working; `amountMinor` is what quote logic reads.
function paymentRow(quote, stage, fields) {
  return {
    kind: "quote",
    quoteId: quote.id,
    quoteNumber: quote.quoteNumber,
    stageId: stage.id,
    invoiceNumber: stage.invoiceNumber,
    clientName: quote.clientName,
    clientEmail: quote.clientEmail || "",
    amountMinor: stage.amountMinor,
    amount: stage.amountMinor / 100,
    currency: quote.currency,
    ...fields,
  };
}

/** Ghana Mobile Money networks a client can pick at checkout. */
const MOMO_NETWORKS = { mtn: "MTN", telecel: "Telecel", airteltigo: "AirtelTigo" };
const NETWORK_NOTE = "network:";

// settle.js writes this prefix when Paystack itself reports the charge failed.
const PAYSTACK_FAILURE_NOTE = "Paystack: ";

/**
 * Whether the admin may archive (hide) a payment row. Only attempts where no
 * money was taken qualify:
 *   - pending and abandoned checkouts;
 *   - failed rows with no Paystack transaction id (checkout never started,
 *     e.g. initialize failed), or whose note is Paystack's own failure.
 * Everything else may hold captured money and stays visible: success (and
 * legacy rows with no status), duplicate (paid twice, refund owed), refunded,
 * and failed rows that settle wrote after a captured charge (amount or
 * currency mismatch, quote not found, mode mismatch). Those carry a
 * paystackId and a note other than the Paystack failure prefix.
 * src/components/AdminDashboard/tabs/Payments/paymentStatus.ts mirrors this.
 */
function canArchivePayment(p) {
  if (!p) return false;
  if (p.status === "pending" || p.status === "abandoned") return true;
  if (p.status !== "failed") return false;
  if (!p.paystackId) return true;
  return typeof p.note === "string" && p.note.startsWith(PAYSTACK_FAILURE_NOTE);
}

/** The network stored on a payment's note at checkout, if any. */
function networkFromNote(note) {
  if (typeof note !== "string" || !note.startsWith(NETWORK_NOTE)) return null;
  const id = note.slice(NETWORK_NOTE.length);
  return Object.prototype.hasOwnProperty.call(MOMO_NETWORKS, id) ? id : null;
}

module.exports = {
  EMAIL_RE,
  MOMO_NETWORKS,
  NETWORK_NOTE,
  networkFromNote,
  PAYSTACK_FAILURE_NOTE,
  canArchivePayment,
  CURRENCIES,
  STATUSES,
  DEFAULT_SCHEDULE,
  DEFAULT_TERMS,
  INVOICE_DUE_DAYS,
  DAY_MS,
  canMove,
  lineMinor,
  optionalTotals,
  LIMITS,
  NEEDS_DETAIL_LABELS,
  parseNeedsTables,
  MAINTENANCE_LEAD_DAYS,
  parseMaintenance,
  planPrices,
  maintenancePlans,
  maintenanceOffer,
  computeTotals,
  stageAmounts,
  scheduleError,
  validateDraft,
  sendError,
  quoteNumber,
  invoiceNumber,
  paymentReference,
  stageStates,
  paymentSummary,
  isExpired,
  paymentRow,
};
