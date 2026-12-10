/* global module, require */
// The daily bill reminders: one email to the owner listing every fixed bill
// that is unpaid and due within 3 days, or past its day. Each bill is named
// at most once a month while due soon and once overdue: a marker record
// is created first (create-only, outside the ledger version, like the payday
// brief's), so a second run, a retry or an overlapping call never repeats it.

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

/**
 * `deps`: { repo, config, send(email) → { ok, error }, link, log }.
 * Answers { sent: n } or { skipped: "off" | "no recipient" | "none" }.
 * Throws 502 when the email fails; its markers stay, so it isn't sent twice.
 */
async function sendBillReminders(deps, now) {
  if (deps.config.off) return { skipped: "off" };
  if (!deps.config.to) return { skipped: "no recipient" };
  const today = dayOf(now);
  const month = today.slice(0, 7);
  const { docs } = await deps.repo.read();
  const have = new Set(docs.filter((d) => d.kind === "bill-reminder").map((d) => d.id));
  const bills = docs.filter((d) => d.kind === "bill");
  const txns = docs.filter((d) => d.kind === "txn");

  const due = billsThisMonth(bills, txns, month, today).rows.filter(
    (r) =>
      (r.state === "soon" || r.state === "overdue") &&
      !have.has(markerId(r.bill.id, month, r.state)),
  );
  const claimed = [];
  for (const row of due) {
    const id = markerId(row.bill.id, month, row.state);
    try {
      await deps.repo.swap(
        stamp({ id, kind: "bill-reminder", billId: row.bill.id, month, stage: row.state }, now),
        null,
      );
      claimed.push(row);
    } catch (err) {
      // Another run named it first.
      if (err !== STALE) throw err;
    }
  }
  if (claimed.length === 0) return { skipped: "none" };

  // Overdue first, then by due date (billsThisMonth's order).
  const listed = [
    ...claimed.filter((r) => r.state === "overdue"),
    ...claimed.filter((r) => r.state !== "overdue"),
  ].map(reminderLine);
  const subject = `Bills: ${listed.map((b) => `${b.name} ${b.short}`).join(", ")}`;
  const email = billReminder({ bills: listed, subject, link: deps.link });
  const result = await deps.send({ to: deps.config.to, ...email });
  if (!result.ok) {
    deps.log?.warn?.(`finance.reminders email failed: ${result.error}`);
    throw new HttpError(502, `The bill reminder email didn't send: ${result.error}`);
  }
  deps.log?.info?.(`finance.reminders sent=${claimed.length}`);
  return { sent: claimed.length };
}

module.exports = { sendBillReminders, reminderConfig };
