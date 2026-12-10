/* global module, require */
// The owner's own Finance emails. Each takes a plain view model and returns
// { subject, html, text }.

const { shell, heading, card, button, buttons, lines } = require("./ui");

const OWNER_REASON = "Sent to you from your Finance tab.";

/**
 * Bills due soon or overdue. `v.bills`: [{ name, left, when }] where `when`
 * reads like "due in 3 days (12 Dec)" or "overdue since 5 Dec", overdue first;
 * `v.subject` is already worked out; `v.link` opens the dashboard.
 */
function billReminder(v) {
  const overdue = v.bills.some((b) => b.overdue);
  const html = shell({
    preview: v.subject,
    reason: OWNER_REASON,
    body:
      heading({
        eyebrow: overdue ? "Bills overdue" : "Bills due soon",
        tone: overdue ? "danger" : "warn",
        title: v.bills.length === 1 ? "A bill needs paying" : `${v.bills.length} bills need paying`,
        intro: "Record the payment under Finance → Bills once it's paid.",
      }) +
      card({
        title: "Bills",
        rows: v.bills.map((b) => [b.name, `${b.left} left, ${b.when}`]),
      }) +
      buttons(button({ href: v.link, label: "Open Bills" })),
  });
  const text = lines(
    ...v.bills.map((b) => `${b.name}: ${b.left} left, ${b.when}.`),
    "",
    "Record the payment under Finance → Bills once it's paid.",
    v.link,
  );
  return { subject: v.subject, html, text };
}

module.exports = { billReminder };
