// POST /api/bill-reminders-due — the daily bill reminders. Called once a day
// by .github/workflows/maintenance-offers.yml with CRON_SECRET in the
// x-cron-key header. Emails the owner (RESEND_TO_EMAIL) about fixed bills due
// within 3 days or overdue, each at most once a month per stage
// (shared/finance/billReminders.js). Answers { sent: n } or
// { skipped: "off" | "no recipient" | "none" }; 502 when the email fails.

const { send, handleError } = require("../shared/http");
const { cronRefusal } = require("../shared/cronAuth");
const { createCosmosFinanceRepo } = require("../shared/finance/repo");
const { sendBillReminders, reminderConfig } = require("../shared/finance/billReminders");
const { sendEmail } = require("../shared/email/send");
const { siteBase } = require("../shared/quotes/views");

function createHandler(deps) {
  return async function (context, req) {
    const refused = cronRefusal(req, deps.secret());
    if (refused) return send(context, refused[0], { error: refused[1] });
    try {
      const result = await sendBillReminders(
        {
          repo: deps.repo(),
          config: deps.config(),
          send: deps.send,
          link: `${siteBase()}/admin/dashboard`,
          log: context.log,
        },
        deps.now(),
      );
      return send(context, 200, result);
    } catch (err) {
      return handleError(context, err, "bill-reminders-due");
    }
  };
}

let repo;
module.exports = createHandler({
  repo: () => (repo ??= createCosmosFinanceRepo()),
  config: () => reminderConfig(),
  send: (email) => sendEmail(email),
  now: () => new Date(),
  secret: () => process.env.CRON_SECRET,
});
module.exports.createHandler = createHandler;
