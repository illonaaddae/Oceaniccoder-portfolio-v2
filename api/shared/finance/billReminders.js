/* global module, require */
// The daily bill reminders: one email to the owner listing every fixed bill
// that is unpaid and due within 3 days, or past its day. Each bill is named
// at most once a month while due soon and once overdue. A marker record is
// claimed first (on its etag, outside the ledger version, like the payday
// brief's), so overlapping runs never send it twice, and stamped `sentAt`
// once the email has gone; a claim whose email failed is tried again later.

const { HttpError } = require("../http");
const { STALE, stamp } = require("../personal");
const { billsThisMonth } = require("./bills");
const { billReminder } = require("../email/financeEmails");
const { money } = require("../email/ui");

const dayOf = (now) => now.toISOString().slice(0, 10);
const markerId = (billId, month, stage) => `bill-reminder-${billId}-${month}-${stage}`;

/** FINANCE_REMINDERS=off stops them; they go to RESEND_TO_EMAIL. */
function reminderConfig(env = process.env) {
  return {
    off: String(env.FINANCE_REMINDERS || "").toLowerCase() === "off",
    to: env.RESEND_TO_EMAIL || "",
  };
}

// Emails write GHS, not the cedi sign, which some mail fonts lack.
const cedis = (minor) => money(minor / 100, "GHS");

const dayLabel = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function soonText(daysLeft) {
  if (daysLeft === 0) return "due today";
  if (daysLeft === 1) return "due tomorrow";
  return `due in ${daysLeft} days`;
}

/** What the email says about one bill. */
function reminderLine(row) {
  const overdue = row.state === "overdue";
  return {
    name: row.bill.name,
    left: cedis(row.leftMinor),
    overdue,
    short: overdue ? "overdue" : soonText(row.daysLeft),
    when: overdue
      ? `overdue since ${dayLabel(row.dueOn)}`
      : `${soonText(row.daysLeft)} (${dayLabel(row.dueOn)})`,
  };
}

/** A claim older than this whose email never went out may be claimed again. */
const RETRY_AFTER_MS = 10 * 60 * 1000;
/** Subjects stay short: the email lists every bill anyway. */
const SUBJECT_MAX = 120;

function nextMonth(month) {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** One line, no control characters, cut with an ellipsis past SUBJECT_MAX. */
function subjectFor(listed) {
  const clean = (t) => t.replace(/[\s\p{Cc}]+/gu, " ").trim();
  const subject = clean(`Bills: ${listed.map((b) => `${b.name} ${b.short}`).join(", ")}`);
  return subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1)}…` : subject;
}

/**
 * Takes one bill's reminder for this run, or returns false when it was sent
 * already or another run holds it. A marker whose email never went out
 * (`sentAt` empty) is taken again once its claim is RETRY_AFTER_MS old.
 */
async function claim(repo, row, now) {
  const id = markerId(row.bill.id, row.month, row.state);
  const fields = { kind: "bill-reminder", billId: row.bill.id, month: row.month, stage: row.state };
  const existing = await repo.readOne(id);
  try {
    if (!existing) {
      await repo.swap(stamp({ id, ...fields, sentAt: "" }, now), null);
      return true;
    }
    const { doc, etag } = existing;
    if (doc.sentAt) return false;
    if (now.getTime() - Date.parse(doc.updatedAt) < RETRY_AFTER_MS) return false;
    await repo.swap({ ...doc, updatedAt: now.toISOString() }, etag);
    return true;
  } catch (err) {
    // Another run took it first.
    if (err === STALE) return false;
    throw err;
  }
}

/** Marks a claimed reminder sent; a failure only risks one repeat later. */
async function markSent(repo, row, now, log) {
  const id = markerId(row.bill.id, row.month, row.state);
  try {
    const current = await repo.readOne(id);
    if (current) await repo.swap({ ...current.doc, sentAt: now.toISOString() }, current.etag);
  } catch (err) {
    log?.warn?.(`finance.reminders couldn't mark ${id} sent: ${err.message ?? err}`);
  }
}

/**
 * `deps`: { repo, config, send(email) → { ok, error }, link, log }.
 * Bills due early next month count in the last days of this one. Answers
 * { sent: n } or { skipped: "off" | "no recipient" | "none" }. Throws 502
 * when the email fails; its reminders are tried again on a later run.
 */
async function sendBillReminders(deps, now) {
  if (deps.config.off) return { skipped: "off" };
  if (!deps.config.to) return { skipped: "no recipient" };
  const today = dayOf(now);
  const month = today.slice(0, 7);
  const { docs } = await deps.repo.read();
  const sent = new Set(docs.filter((d) => d.kind === "bill-reminder" && d.sentAt).map((d) => d.id));
  const bills = docs.filter((d) => d.kind === "bill");
  const txns = docs.filter((d) => d.kind === "txn");

  const due = [month, nextMonth(month)]
    .flatMap((m) => billsThisMonth(bills, txns, m, today).rows.map((r) => ({ ...r, month: m })))
    .filter(
      (r) =>
        (r.state === "soon" || r.state === "overdue") &&
        !sent.has(markerId(r.bill.id, r.month, r.state)),
    );
  const claimed = [];
  for (const row of due) if (await claim(deps.repo, row, now)) claimed.push(row);
  if (claimed.length === 0) return { skipped: "none" };

  // Overdue first, then by due date.
  const listed = [
    ...claimed.filter((r) => r.state === "overdue"),
    ...claimed.filter((r) => r.state !== "overdue").sort((a, b) => a.daysLeft - b.daysLeft),
  ].map(reminderLine);
  const email = billReminder({ bills: listed, subject: subjectFor(listed), link: deps.link });
  const result = await deps.send({ to: deps.config.to, ...email });
  if (!result.ok) {
    deps.log?.warn?.(`finance.reminders email failed: ${result.error}`);
    throw new HttpError(502, `The bill reminder email didn't send: ${result.error}`);
  }
  for (const row of claimed) await markSent(deps.repo, row, now, deps.log);
  deps.log?.info?.(`finance.reminders sent=${claimed.length}`);
  return { sent: claimed.length };
}

module.exports = { sendBillReminders, reminderConfig };
