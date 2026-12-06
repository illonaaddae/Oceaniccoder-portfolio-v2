// Formatting and view models. Client and admin views are whitelists: a field
// reaches the browser only if it is listed here.

const M = require("./model");
const MP = require("./maintenancePlan");
const { signReceipt, signPlan } = require("../tokens");
const { money } = require("../email/ui");

const METHOD_LABELS = {
  card: "Card",
  momo: "Mobile Money",
  apple_pay: "Apple Pay",
  bank: "Bank transfer",
  cash: "Cash",
};

/** "Mobile Money (MTN)" when the client picked a network, else the plain method name. */
function methodLabel(p) {
  const base = METHOD_LABELS[p.method] || p.method || "";
  const network = p.method === "momo" ? M.networkFromNote(p.note) : null;
  return network ? `${base} (${M.MOMO_NETWORKS[network]})` : base;
}
const PROBLEMS = {
  duplicate: "A second payment arrived for a stage that was already paid. Refund it in Paystack.",
  underpaid: "The amount paid is less than the stage amount, so the stage was not marked paid.",
  overpaid:
    "The amount paid is more than the stage amount, so the stage was not marked paid. Refund the difference or record it by hand.",
  "currency-mismatch":
    "The payment was made in a different currency from the quote, so the stage was not marked paid.",
  "no-expected-amount":
    "The stage amount could not be worked out, so the stage was not marked paid.",
  "mode-mismatch":
    "A test-mode payment reached the live key (or the reverse). It was not recorded as revenue.",
  "plan cancelled":
    "A maintenance payment arrived after the client cancelled the plan, so the plan was not started. Refund it in Paystack.",
  "plan changed":
    "A maintenance payment arrived for a plan that has since been replaced, so it was not applied. Refund it in Paystack.",
};

function siteBase() {
  return (process.env.SITE_URL || "https://oceaniccoder.dev").replace(/\/$/, "");
}

function formatMoney(minor, currency) {
  return money((Number(minor) || 0) / 100, currency);
}

function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Accra",
  }).format(date);
}

function firstName(name) {
  return (
    String(name || "")
      .trim()
      .split(/\s+/)[0] || "there"
  );
}

function planSummary(schedule) {
  return schedule.map((s) => `${s.percent}% ${s.label.toLowerCase()}`).join(", ");
}

// A client link, with the one-time link code in the fragment when there is
// one: a fragment never reaches a server, a log or a Referer header. The page
// reads it, signs the browser in and drops it (src/utils/linkCode.ts).
function clientLink(base, token, path, linkCode) {
  return `${base}/q/${token}${path}${linkCode ? `#k=${linkCode}` : ""}`;
}

function quoteLink(token, base = siteBase(), linkCode = null) {
  return clientLink(base, token, "", linkCode);
}

/** The plan page link; throws without a secret (a link that can't open is no use). */
function planPath(quoteId, secret) {
  if (!secret) throw new Error("RECEIPT_SIGNING_SECRET is not configured");
  return `/plan/${encodeURIComponent(quoteId)}?s=${signPlan(quoteId, secret)}`;
}

const planUrl = (quoteId, secret, base = siteBase()) => `${base}${planPath(quoteId, secret)}`;

function receiptPath(reference, secret) {
  if (!secret || !reference) return null;
  return `/receipt/${encodeURIComponent(reference)}?s=${signReceipt(reference, secret)}`;
}

function stageDueDate(stage) {
  return stage.dueAt
    ? new Date(Date.parse(stage.dueAt) + M.INVOICE_DUE_DAYS * M.DAY_MS).toISOString()
    : null;
}

function stageView(stage, receiptSecret) {
  return {
    id: stage.id,
    label: stage.label,
    note: stage.note || "",
    percent: stage.percent,
    amountMinor: stage.amountMinor,
    index: stage.index,
    state: stage.state,
    dueAt: stage.dueAt,
    dueBy: stageDueDate(stage),
    overdue: stage.overdue,
    invoiceNumber: stage.invoiceNumber,
    paidAt: stage.paidAt,
    receiptPath: stage.state === "paid" ? receiptPath(stage.reference, receiptSecret) : null,
  };
}

// The needs tables, field by field, so nothing unlisted reaches the browser.
function needsView(n) {
  if (!n || typeof n !== "object") return null;
  return {
    intro: n.intro || "",
    groups: (Array.isArray(n.groups) ? n.groups : []).map((g) => ({
      id: g.id,
      title: g.title || "",
      intro: g.intro || "",
      detailLabel: g.detailLabel === "Notes" ? "Notes" : "Used for",
      rows: (Array.isArray(g.rows) ? g.rows : []).map((r) => ({
        id: r.id,
        item: r.item || "",
        detail: r.detail || "",
        when: r.when || "",
      })),
      footnote: g.footnote || "",
    })),
  };
}

// The maintenance section, field by field. Null unless it is set (a free
// period or at least one plan), matching parseMaintenance.
function maintenanceView(m) {
  if (!m || typeof m !== "object") return null;
  const freeDays = Number.isInteger(m.freeDays) ? m.freeDays : 0;
  const plans = (Array.isArray(m.plans) ? m.plans : []).map((p) => ({
    id: p.id,
    name: p.name || "",
    ...M.planPrices(p),
    includes: p.includes || "",
  }));
  if (freeDays <= 0 && !plans.length) return null;
  return { freeDays, freeText: m.freeText || "", plans, note: m.note || "" };
}

function extrasView(x) {
  return { needs: needsView(x && x.needs), maintenance: maintenanceView(x && x.maintenance) };
}

/** The admin's view of the maintenance offer timing (see model.maintenanceOffer). */
function maintenanceOfferState(quote, stages) {
  const o = M.maintenanceOffer(quote, stages);
  return o ? { launchedAt: o.launchedAt, dueAt: o.dueAt, sentAt: o.sentAt } : null;
}

function clientQuoteView(q, stages, { receiptSecret } = {}) {
  const summary = M.paymentSummary(stages);
  return {
    quoteNumber: q.quoteNumber,
    revision: q.revision,
    status: q.status,
    currency: q.currency,
    title: q.title,
    overview: q.overview || "",
    scope: q.scope || "",
    timeline: q.timeline || "",
    notes: q.notes || "",
    terms: q.terms || "",
    clientName: q.clientName,
    clientCompany: q.clientCompany || "",
    clientEmail: q.clientEmail || "",
    items: q.items.map((i) => ({
      id: i.id,
      description: i.description,
      qty: i.qty,
      unitMinor: i.unitMinor,
      lineMinor: M.lineMinor(i),
      detail: i.detail || "",
    })),
    highlights: q.highlights || [],
    discountLabel: q.discountLabel || "",
    runningCosts: q.runningCosts || [],
    exclusions: q.exclusions || "",
    assumptions: q.assumptions || "",
    nextSteps: q.nextSteps || "",
    optionalTitle: q.optionalTitle || "",
    optionalItems: (q.optionalItems || []).map((i) => ({
      id: i.id,
      description: i.description,
      qty: i.qty,
      unitMinor: i.unitMinor,
      lineMinor: M.lineMinor(i),
      detail: i.detail || "",
    })),
    optionalTotalMinor: M.optionalTotals(q.optionalItems || []).optionalTotalMinor,
    extras: extrasView(q.extras),
    subtotalMinor: q.subtotalMinor,
    discountMinor: q.discountMinor || 0,
    totalMinor: q.totalMinor,
    issuedAt: q.sentAt || null,
    validUntil: q.validUntil || null,
    acceptedName: q.acceptedName || null,
    respondedAt: q.respondedAt || null,
    stages: stages.map((s) => stageView(s, receiptSecret)),
    summary: {
      paidMinor: summary.paidMinor,
      balanceMinor: summary.balanceMinor,
      complete: summary.complete,
    },
    contact: { email: "hello@oceaniccoder.dev", whatsapp: process.env.CONTACT_WHATSAPP || "" },
    maintenancePlanPath:
      receiptSecret && M.maintenanceOffer(q, stages) ? planPath(q.id, receiptSecret) : null,
  };
}

// Explicit whitelist: a stored field reaches the admin UI only if it is listed
// here. Hashes, Appwrite $-metadata and unknown future fields are dropped.
function adminQuoteView(q) {
  return {
    id: q.id ?? null,
    quoteNumber: q.quoteNumber ?? null,
    revision: q.revision ?? null,
    status: q.status ?? null,
    currency: q.currency ?? null,
    title: q.title ?? null,
    overview: q.overview ?? null,
    scope: q.scope ?? null,
    timeline: q.timeline ?? null,
    notes: q.notes ?? null,
    terms: q.terms ?? null,
    clientName: q.clientName ?? null,
    clientEmail: q.clientEmail ?? null,
    clientPhone: q.clientPhone ?? null,
    clientCompany: q.clientCompany ?? null,
    items: q.items ?? null,
    highlights: q.highlights ?? null,
    discountLabel: q.discountLabel ?? null,
    runningCosts: q.runningCosts ?? null,
    exclusions: q.exclusions ?? null,
    assumptions: q.assumptions ?? null,
    nextSteps: q.nextSteps ?? null,
    optionalTitle: q.optionalTitle ?? null,
    optionalItems: q.optionalItems ?? null,
    extras: extrasView(q.extras),
    discountMinor: q.discountMinor ?? null,
    subtotalMinor: q.subtotalMinor ?? null,
    totalMinor: q.totalMinor ?? null,
    schedule: q.schedule ?? null,
    validDays: q.validDays ?? null,
    validUntil: q.validUntil ?? null,
    inquiryId: q.inquiryId ?? null,
    sentAt: q.sentAt ?? null,
    viewedAt: q.viewedAt ?? null,
    respondedAt: q.respondedAt ?? null,
    acceptedName: q.acceptedName ?? null,
    acceptedUa: q.acceptedUa ?? null,
    declineReason: q.declineReason ?? null,
    payState: q.payState ?? null,
    requirementsId: q.requirementsId ?? null,
    maintenanceOfferSentAt: q.maintenanceOfferSentAt ?? null,
    createdAt: q.createdAt ?? null,
    updatedAt: q.updatedAt ?? null,
    hasLink: Boolean(q.tokenHash),
  };
}

function summarize(q, stages) {
  const s = M.paymentSummary(stages);
  return {
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title,
    clientName: q.clientName,
    clientEmail: q.clientEmail || "",
    status: q.status,
    currency: q.currency,
    totalMinor: q.totalMinor,
    paidMinor: s.paidMinor,
    complete: s.complete,
    nextDue: s.nextDue
      ? { id: s.nextDue.id, label: s.nextDue.label, overdue: s.nextDue.overdue }
      : null,
    sentAt: q.sentAt || null,
    viewedAt: q.viewedAt || null,
    // For the admin Analytics tab (win rate, time to decision, expiry,
    // inquiry-to-quote rate, why quotes were lost). Admin-only: the only
    // caller is quote-admin "list", behind requireAdmin.
    createdAt: q.createdAt || null,
    respondedAt: q.respondedAt || null,
    validUntil: q.validUntil || null,
    inquiryId: q.inquiryId || null,
    declineReason: q.declineReason || null,
    updatedAt: q.updatedAt || q.createdAt || null,
    // Stage invoices that exist for the client (requested or paid), for the
    // dashboard's Invoices tab. "later" stages haven't been invoiced yet.
    invoices: stages
      .filter((st) => st.state === "due" || st.state === "paid")
      .map((st) => ({
        stageId: st.id,
        invoiceNumber: st.invoiceNumber,
        label: st.label,
        percent: st.percent,
        amountMinor: st.amountMinor,
        state: st.state,
        // When the stage was requested (the deposit: when the quote was accepted).
        issuedAt: st.dueAt || null,
        dueBy: stageDueDate(st),
        overdue: Boolean(st.overdue),
        paidAt: st.paidAt || null,
      })),
  };
}

function paymentView(p) {
  return {
    id: p.id,
    reference: p.paystackReference,
    stageId: p.stageId,
    amountMinor: p.amountMinor,
    currency: p.currency,
    method: p.method,
    status: p.status,
    paidAt: p.paidAt || null,
    note: p.note || "",
    recordedBy: p.recordedBy || "",
    createdAt: p.createdAt || null,
  };
}

function receiptView(q, p, stages) {
  const stage = stages.find((s) => s.id === p.stageId);
  const summary = M.paymentSummary(stages);
  return {
    quoteNumber: q.quoteNumber,
    title: q.title,
    clientName: q.clientName,
    clientCompany: q.clientCompany || "",
    stageLabel: stage ? stage.label : p.stageId,
    invoiceNumber: stage ? stage.invoiceNumber : p.invoiceNumber,
    amountMinor: p.amountMinor,
    currency: p.currency,
    method: methodLabel(p),
    reference: p.paystackReference,
    paidAt: p.paidAt,
    balanceMinor: summary.balanceMinor,
  };
}

function invoiceCard(q, stage, token, base, linkCode) {
  return {
    invoiceNumber: stage.invoiceNumber,
    label: `${stage.label} (${stage.percent}%)`,
    amount: formatMoney(stage.amountMinor, q.currency),
    dueDate: formatDate(stageDueDate(stage)) || "On receipt",
    payLink: clientLink(base, token, `/pay/${stage.id}`, linkCode),
    invoiceLink: clientLink(base, token, `/invoice/${stage.id}`, linkCode),
  };
}

// linkCode: the one-time code for the client's own copy of the email, or null.
// codeByEmail: a copy without one while the gate is on (an extra Email again
// address), so the email says the link asks for a code.
function quoteSentView(q, token, base = siteBase(), linkCode = null, codeByEmail = false) {
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    revision: q.revision,
    title: q.title,
    total: formatMoney(q.totalMinor, q.currency),
    validUntil: formatDate(q.validUntil),
    planSummary: planSummary(q.schedule),
    // One stage means paying in full: the emails then drop the deposit wording.
    singleStage: q.schedule.length === 1,
    link: quoteLink(token, base, linkCode),
    linkOpens: Boolean(linkCode),
    codeByEmail: !linkCode && codeByEmail,
  };
}

function acceptedView(q, token, stages, base = siteBase(), linkCode = null) {
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    title: q.title,
    acceptedName: q.acceptedName || q.clientName,
    invoice: stages.length ? invoiceCard(q, stages[0], token, base, linkCode) : null,
    singleStage: stages.length === 1,
    link: quoteLink(token, base, linkCode),
  };
}

function decisionView(q, decision, base = siteBase()) {
  return {
    decision,
    clientName: q.clientName,
    clientEmail: q.clientEmail || "",
    quoteNumber: q.quoteNumber,
    title: q.title,
    total: formatMoney(q.totalMinor, q.currency),
    acceptedName: q.acceptedName || "",
    reason: q.declineReason || "",
    adminLink: `${base}/admin/dashboard`,
  };
}

function requestView(q, stage, token, stages, base = siteBase(), linkCode = null) {
  const s = M.paymentSummary(stages);
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    title: q.title,
    invoice: invoiceCard(q, stage, token, base, linkCode),
    paidSoFar: formatMoney(s.paidMinor, q.currency),
    balanceAfter: formatMoney(Math.max(0, s.balanceMinor - stage.amountMinor), q.currency),
  };
}

function receiptEmailView(
  q,
  p,
  stages,
  base = siteBase(),
  secret = process.env.RECEIPT_SIGNING_SECRET,
  linkCode = null,
) {
  const s = M.paymentSummary(stages);
  const stage = stages.find((x) => x.id === p.stageId);
  const path = receiptPath(p.paystackReference, secret);
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    title: q.title,
    stageLabel: stage ? stage.label : p.stageId,
    amount: formatMoney(p.amountMinor, p.currency),
    method: methodLabel(p),
    reference: p.paystackReference,
    paidAt: formatDate(p.paidAt),
    receiptLink: path ? `${base}${path}${linkCode ? `#k=${linkCode}` : ""}` : "",
    balance: formatMoney(s.balanceMinor, q.currency),
    complete: s.complete,
  };
}

/** wa.me link for CONTACT_WHATSAPP, or "" when it is not set. */
function whatsappLink(number = process.env.CONTACT_WHATSAPP) {
  const digits = String(number || "").replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : "";
}

const lineList = (text) =>
  String(text || "")
    .split("\n")
    .map((l) => l.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean);

function maintenanceOfferEmailView(q, stages, { now = new Date(), whatsapp, planUrl = null } = {}) {
  const m = maintenanceView(q.extras && q.extras.maintenance) || { plans: [], freeDays: 0 };
  const offer = M.maintenanceOffer(q, stages);
  const freeEndsAt = offer && offer.freeDays > 0 ? offer.freeEndsAt : null;
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    title: q.title,
    freeDays: m.freeDays,
    freeEnds: formatDate(freeEndsAt),
    freeEnded: Boolean(freeEndsAt) && Date.parse(freeEndsAt) <= now.getTime(),
    plans: m.plans.map((p) => ({
      name: p.name,
      monthly: p.monthlyMinor == null ? null : formatMoney(p.monthlyMinor, q.currency),
      yearly: p.yearlyMinor == null ? null : formatMoney(p.yearlyMinor, q.currency),
      includes: lineList(p.includes),
    })),
    note: m.note || "",
    whatsappLink: whatsapp === undefined ? whatsappLink() : whatsapp,
    planUrl: planUrl || null,
  };
}

/**
 * A client's maintenance plan, ready for its emails. Never carries the
 * card authorization: only the brand and last 4 digits.
 * movedToInvoice: the first card payment could not be saved for repeat
 * charges, so the plan continues on invoices.
 */
function planEmailView(
  q,
  plan,
  { base = siteBase(), planUrl = null, payment = null, movedToInvoice = false, reason = null } = {},
) {
  const paidThrough = plan.paidThrough ? formatDate(plan.paidThrough) : "";
  return {
    clientFirstName: firstName(q.clientName),
    clientName: q.clientName,
    quoteNumber: q.quoteNumber,
    title: q.title,
    planName: plan.name,
    period: plan.period,
    amount: formatMoney(plan.amountMinor, plan.currency),
    startsOn: formatDate(plan.startsOn),
    paidThrough,
    nextOn: paidThrough || formatDate(plan.startsOn),
    method: plan.method,
    card: plan.card ? { brand: plan.card.brand, last4: plan.card.last4 } : null,
    movedToInvoice: Boolean(movedToInvoice),
    endedNow: plan.status === "cancelled",
    planUrl: planUrl || null,
    termsUrl: `${base}/maintenance-terms`,
    adminLink: `${base}/admin/dashboard`,
    reference: payment ? payment.paystackReference || "" : "",
    paidAt: payment ? formatDate(payment.paidAt) : "",
    // The period a payment covers, and what the next unpaid period owes.
    covers: payment ? periodCovers(plan, payment.period) : "",
    firstPeriod: plan.periodsPaid === 0,
    dueOn: formatDate(MP.dueOn(plan)),
    invoiceNumber: MP.periodInvoiceNumber(q.quoteNumber, plan.seq, plan.periodsPaid + 1),
    stopsOn: plan.dunning ? formatDate(MP.addDays(plan.dunning.since, MP.STOP_DAY)) : "",
    reason: reason || "",
  };
}

function periodCovers(plan, n) {
  if (!n) return "";
  const from = MP.periodStart(plan, n);
  const to = MP.periodEnd(plan.startsOn, plan.period, n);
  return `${formatDate(from)} to ${formatDate(to)}`;
}

function alertView(q, p, stages, kind, problem, base = siteBase()) {
  const stage = stages ? stages.find((x) => x.id === p.stageId) : null;
  return {
    kind,
    problem: problem ? PROBLEMS[problem] || problem : "",
    clientName: q.clientName,
    quoteNumber: q.quoteNumber,
    title: q.title,
    stageLabel: stage
      ? stage.label
      : p.kind === "maintenance"
        ? `Maintenance plan, ${p.invoiceNumber}`
        : p.stageId,
    amount: formatMoney(p.amountMinor, p.currency),
    method: methodLabel(p),
    reference: p.paystackReference,
    balance: stages ? formatMoney(M.paymentSummary(stages).balanceMinor, q.currency) : "",
    adminLink: `${base}/admin/dashboard`,
  };
}

// The access-code email. The code is the only secret in it; no link.
function accessCodeView(q, code, minutes) {
  return {
    clientFirstName: firstName(q.clientName),
    quoteNumber: q.quoteNumber,
    code,
    minutes,
  };
}

// The owner's alert when a code locks out after five wrong tries. blocked:
// the quote's 15th wrong code; no more codes are sent or checked on this link.
function accessLockedView(q, at, blocked = false, base = siteBase()) {
  return {
    blocked,
    clientName: q.clientName,
    quoteNumber: q.quoteNumber,
    title: q.title,
    lockedOn: formatDate(at),
    adminLink: `${base}/admin/dashboard`,
  };
}

module.exports = {
  METHOD_LABELS,
  PROBLEMS,
  siteBase,
  formatMoney,
  formatDate,
  firstName,
  planSummary,
  quoteLink,
  receiptPath,
  planPath,
  planUrl,
  planEmailView,
  maintenanceView,
  clientQuoteView,
  adminQuoteView,
  summarize,
  paymentView,
  receiptView,
  quoteSentView,
  acceptedView,
  decisionView,
  requestView,
  receiptEmailView,
  alertView,
  accessCodeView,
  accessLockedView,
  maintenanceOfferState,
  maintenanceOfferEmailView,
  whatsappLink,
};
