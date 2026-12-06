// A client's maintenance plan: the rules for choosing one, its billing
// periods, the card consent, and what of it may leave the server.
// The plan lives on the quote as `maintenancePlan` (the portfolio database is
// at its container cap); ended plans move to `pastMaintenancePlans`.
// Spec: docs/superpowers/specs/2026-12-05-maintenance-billing-design.md.

const crypto = require("crypto");
const M = require("./model");
const { money } = require("../email/ui");
const { HttpError } = require("../http");
const { newId } = require("../cosmos");

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const OPEN_STATUSES = ["scheduled", "active", "overdue"];
const INVOICE_DAYS_BEFORE = 3;
const REMINDER_DAYS = [3, 6];
const STOP_DAY = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const UNAVAILABLE = "Maintenance billing is unavailable right now. Please try again later.";

let billingErrorLogged = false;

/** MAINTENANCE_BILLING: unset, "" or "on" is on; "off" is off; anything else is refused. */
function billingEnabled(env = process.env, logError = console.error) {
  const value = env.MAINTENANCE_BILLING;
  if (value === undefined || value === "" || value === "on") return true;
  if (value === "off") return false;
  if (!billingErrorLogged) {
    billingErrorLogged = true;
    logError('maintenance-billing: MAINTENANCE_BILLING must be "on" or "off"');
  }
  throw new HttpError(503, UNAVAILABLE);
}

const isoDay = (date) => date.toISOString().slice(0, 10);

/** The plan starts when free support ends, or today if that day has passed. */
function startDate(offer, now) {
  const today = isoDay(now);
  const freeEnd = isoDay(new Date(offer.freeEndsAt));
  return freeEnd > today ? freeEnd : today;
}

const daysIn = (year, monthIndex) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

/**
 * The day period `n` ends (the next one starts): n months or years after
 * the start, on the start's day of the month, or the month's last day when
 * it is shorter (31 January + 1 month is 28 February, + 2 months 31 March).
 */
function periodEnd(startsOn, period, n) {
  const [y, m, d] = startsOn.split("-").map(Number);
  const months = m - 1 + n * (period === "year" ? 12 : 1);
  const year = y + Math.floor(months / 12);
  const monthIndex = months % 12;
  const day = Math.min(d, daysIn(year, monthIndex));
  return isoDay(new Date(Date.UTC(year, monthIndex, day)));
}

const formatMinor = (minor, currency) => money(minor / 100, currency);

function consentText(amountMinor, currency, period) {
  return `Charge ${formatMinor(amountMinor, currency)} to this card every ${period} until I cancel.`;
}

const findPlan = (quote, planId) =>
  M.maintenancePlans(quote).find((p) => p && p.id === planId) || null;

/** Why this choice can't start a plan, in the client's words, or null. */
function chooseError(quote, offer, choice) {
  if (!offer) return "Maintenance plans open once your project has launched.";
  const current = quote.maintenancePlan;
  if (current && OPEN_STATUSES.includes(current.status))
    return "You already have a plan. Cancel it first to choose another.";
  const plan = findPlan(quote, choice.planId);
  if (!plan) return "Choose one of the plans on your quote.";
  const prices = M.planPrices(plan);
  const price =
    choice.period === "month"
      ? prices.monthlyMinor
      : choice.period === "year"
        ? prices.yearlyMinor
        : null;
  if (!price) return "Choose monthly, or yearly where the plan offers it.";
  if (choice.method !== "card" && choice.method !== "invoice") return "Choose card or invoice.";
  if (typeof choice.email !== "string" || !M.EMAIL_RE.test(choice.email.trim()))
    return "Enter a valid email for your receipts.";
  if (choice.method === "card" && choice.consent !== true)
    return "Tick the box to agree to automatic charges.";
  return null;
}

/** A new plan from a choice chooseError accepted; the price is fixed now. */
function newPlan({ quote, offer, choice, now, seq }) {
  const plan = findPlan(quote, choice.planId);
  const prices = M.planPrices(plan);
  const amountMinor = choice.period === "year" ? prices.yearlyMinor : prices.monthlyMinor;
  const at = now.toISOString();
  return {
    id: `mp-${newId()}`,
    seq,
    planId: plan.id,
    name: plan.name,
    period: choice.period,
    amountMinor,
    currency: quote.currency,
    method: choice.method,
    status: "scheduled",
    startsOn: startDate(offer, now),
    periodsPaid: 0,
    paidThrough: null,
    clientEmail: choice.email.trim(),
    consent:
      choice.method === "card"
        ? { text: consentText(amountMinor, quote.currency, choice.period), at, amountMinor }
        : null,
    card: null,
    cardAuth: null,
    cancelAt: null,
    cancelledAt: null,
    startedAt: null,
    note: null,
    createdAt: at,
  };
}

const dayMs = (iso) => Date.parse(`${iso}T00:00:00Z`);
const addDays = (iso, n) => isoDay(new Date(dayMs(iso) + n * DAY_MS));
const daysBetween = (from, to) => Math.round((dayMs(to) - dayMs(from)) / DAY_MS);

/** The day the next unpaid period is due: the start, then the paid-through day. */
const dueOn = (plan) => (plan.periodsPaid > 0 ? plan.paidThrough : plan.startsOn);

/** The first day of period n (1-based). */
const periodStart = (plan, n) =>
  n <= 1 ? plan.startsOn : periodEnd(plan.startsOn, plan.period, n - 1);

/** A card Paystack can charge automatically is saved on the plan. */
const hasSavedCard = (plan) => Boolean(plan && plan.method === "card" && plan.cardAuth);

/** Cards expire at the end of their expiry month. Unknown expiry: not expired. */
function cardExpired(card, onDay) {
  const month = Number(card && card.expMonth);
  let year = Number(card && card.expYear);
  if (!month || !year) return false;
  if (year < 100) year += 2000;
  const [y, m] = onDay.split("-").map(Number);
  return year < y || (year === y && month < m);
}

/** The fixed Paystack reference of the automatic charge for period n. */
const autoReference = (planRecordId, n) => `mnt-${planRecordId}-${n}`;

/**
 * The one thing the daily run does to a plan today ("YYYY-MM-DD"), or null:
 *   end      its cancel date has come;
 *   stop     7 days after the first ask or the missed email, still unpaid;
 *   remind   days 3 and 6 of that (a late run sends only the latest);
 *   firstPay the first period is due: the "pay your first month" email;
 *   charge   a saved card, on or after the due date;
 *   invoice  no saved card: from 3 days before the due date;
 *   missed   that invoice is still unpaid the day after its due date.
 */
function billingStep(plan, today) {
  if (!plan || !OPEN_STATUSES.includes(plan.status)) return null;
  const period = plan.periodsPaid + 1;
  if (plan.cancelAt) {
    // A charge sent before the cancel is settled first; the plan ends after.
    if (plan.charging === period) return { type: "charge", period };
    return today >= plan.cancelAt ? { type: "end" } : null;
  }
  const dunning = plan.dunning && plan.dunning.period === period ? plan.dunning : null;
  if (dunning) {
    const age = daysBetween(dunning.since, today);
    if (age >= STOP_DAY) return { type: "stop" };
    for (let i = REMINDER_DAYS.length; i > 0; i--) {
      if (age >= REMINDER_DAYS[i - 1])
        return dunning.reminders < i ? { type: "remind", reminders: i } : null;
    }
    return null;
  }
  const due = dueOn(plan);
  if (plan.periodsPaid === 0) return today >= plan.startsOn ? { type: "firstPay", period } : null;
  if (hasSavedCard(plan)) return today >= due ? { type: "charge", period } : null;
  if (plan.invoicedPeriod !== period)
    return today >= addDays(due, -INVOICE_DAYS_BEFORE) ? { type: "invoice", period } : null;
  return today > due ? { type: "missed", period } : null;
}

/**
 * The client may pay now: the first period from its start date, an overdue
 * period, or (no saved card) a renewal from 3 days before it is due. A
 * saved card is charged by the daily run, and a cancelled plan owes nothing.
 */
function payable(plan, now) {
  if (!plan || plan.cancelAt) return false;
  const today = isoDay(now);
  if (plan.status === "overdue") return true;
  if (plan.status === "scheduled") return plan.periodsPaid === 0 && plan.startsOn <= today;
  const due = dueOn(plan);
  if (plan.status !== "active" || hasSavedCard(plan) || !due) return false;
  return today >= addDays(due, -INVOICE_DAYS_BEFORE);
}

function paymentReference(quoteNumber, seq, n) {
  let suffix = "";
  for (let i = 0; i < 8; i++) suffix += REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)];
  return `${quoteNumber}-M${seq}-${n}-${suffix}`;
}

const periodInvoiceNumber = (quoteNumber, seq, n) => `${quoteNumber}-M${seq}-${n}`;

/**
 * What a verified Paystack transaction says about the card. Only a card
 * Paystack marks reusable gives an authorization to charge again; the code
 * stays on the server (publicPlan drops it).
 */
function cardFromTransaction(tx) {
  const a = (tx && tx.authorization) || null;
  if (!a || tx.channel !== "card") return { reusable: false, card: null, auth: null };
  const card = {
    brand: String(a.brand || a.card_type || "card").trim(),
    last4: String(a.last4 || ""),
    expMonth: String(a.exp_month || ""),
    expYear: String(a.exp_year || ""),
  };
  if (a.reusable !== true || !a.authorization_code) return { reusable: false, card, auth: null };
  return {
    reusable: true,
    card,
    auth: {
      code: a.authorization_code,
      signature: a.signature || null,
      email: (tx.customer && tx.customer.email) || null,
    },
  };
}

/** The plan as the client and the admin may see it. */
function publicPlan(plan) {
  if (!plan) return null;
  const { cardAuth: _cardAuth, clientEmail: _clientEmail, ...shown } = plan;
  return shown;
}

/**
 * The plan after a cancel, by the client or the owner. A paid-up plan runs
 * to the end of its period; one with nothing paid, or a missed period, ends
 * now. Either way the saved card is forgotten.
 */
function cancelledPlan(p, nowIso) {
  return p.status === "active" && p.periodsPaid > 0
    ? { ...p, cancelAt: p.paidThrough, cardAuth: null }
    : { ...p, status: "cancelled", cancelledAt: nowIso, cardAuth: null };
}

/** MAINTENANCE_BILLING as the admin tab shows it: "on", "off" or "invalid". */
function billingState(env = process.env) {
  try {
    return billingEnabled(env, () => {}) ? "on" : "off";
  } catch {
    return "invalid";
  }
}

const PERIOD_WORD = { month: "monthly", year: "yearly" };
const METHOD_WORD = { card: "card", invoice: "invoice" };

/**
 * What happened to a plan, newest first, from its own dates and its payment
 * rows (there is no separate event log). Reminders show only for the
 * current missed period: paying clears them.
 */
function planEvents(plan, payments = []) {
  const events = [];
  const add = (at, text) => {
    if (at) events.push({ at, text });
  };
  add(
    plan.createdAt,
    `Chose ${plan.name}, ${PERIOD_WORD[plan.period] || plan.period}, ${METHOD_WORD[plan.method] || plan.method}`,
  );
  add(plan.startedAt, "Plan started");
  add(plan.methodChangedAt, `Switched to ${METHOD_WORD[plan.method] || plan.method}`);
  for (const p of payments) {
    if (p.kind !== "maintenance" || p.planRecordId !== plan.id) continue;
    const amount = formatMinor(p.amountMinor, p.currency);
    const how = p.bankReference ? `${p.method}, ref ${p.bankReference}` : p.method;
    if (p.status === "success") add(p.paidAt, `Paid ${amount} for period ${p.period} (${how})`);
    else if (p.status === "failed")
      add(
        p.updatedAt || p.createdAt,
        `Payment failed for period ${p.period}${p.note ? `: ${p.note}` : ""}`,
      );
    else if (p.status === "duplicate")
      add(p.updatedAt || p.createdAt, `Duplicate payment for period ${p.period}: refund it`);
  }
  if (plan.dunning) {
    const since = `${plan.dunning.since}T08:00:00.000Z`;
    add(
      since,
      plan.dunning.period === 1
        ? "First payment asked for"
        : `Payment missed (period ${plan.dunning.period})`,
    );
    for (let i = 1; i <= plan.dunning.reminders; i++)
      add(`${addDays(plan.dunning.since, REMINDER_DAYS[i - 1])}T08:00:00.000Z`, "Reminder sent");
  }
  add(plan.stoppedAt, "Stopped: unpaid for a week");
  if (plan.cancelAt && plan.status !== "cancelled")
    add(plan.cancelAt, `Cancelled: ends on ${plan.cancelAt}`);
  add(plan.cancelledAt, "Ended");
  // Newest first; at the same moment (a payment and the start it caused),
  // the later-added event first.
  return events
    .map((e, i) => ({ ...e, i }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.i - a.i))
    .map(({ at, text }) => ({ at, text }));
}

module.exports = {
  billingEnabled,
  isoDay,
  startDate,
  periodEnd,
  consentText,
  chooseError,
  newPlan,
  payable,
  paymentReference,
  periodInvoiceNumber,
  cardFromTransaction,
  publicPlan,
  addDays,
  daysBetween,
  dueOn,
  periodStart,
  hasSavedCard,
  cardExpired,
  autoReference,
  billingStep,
  cancelledPlan,
  billingState,
  planEvents,
  OPEN_STATUSES,
  STOP_DAY,
};
