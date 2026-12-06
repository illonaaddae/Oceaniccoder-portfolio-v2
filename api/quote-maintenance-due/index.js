// POST /api/quote-maintenance-due — sends every maintenance offer that is due.
// Called once a day by .github/workflows/maintenance-offers.yml with the
// shared secret in the x-cron-key header. A quote is due when it is fully
// paid, has at least one plan, has no maintenanceOfferSentAt yet and its
// offer date (a week before the free period ends) has passed.
//
// The same daily run deletes quote and invoice access lock rows past their
// retention, in one pass over the locks (pruneAcrossSchemes in
// shared/access/core.js; receipts share the quote rows). A clean-up failure
// is logged and never stops or fails the offers.

const { send, handleError } = require("../shared/http");
const { cronRefusal } = require("../shared/cronAuth");
const M = require("../shared/quotes/model");
const { createServices } = require("../shared/quotes/service");
const { sendMaintenanceOffer } = require("../shared/quotes/maintenance");
const { pruneAcrossSchemes } = require("../shared/access/core");
const { quoteAccess } = require("../shared/quotes/accessScheme");
const { invoiceAccess } = require("../shared/invoices/access");
const { getDatabase } = require("../shared/cosmos");
const { createCosmosInvoiceStore } = require("../shared/invoices/store.cosmos");

function createHandler(deps) {
  return async function (context, req) {
    const refused = cronRefusal(req, deps.secret());
    if (refused) return send(context, refused[0], { error: refused[1] });

    try {
      const svc = deps.services();
      const nowMs = svc.now().getTime();
      let sent = 0;
      let failed = 0;
      for (const quote of await svc.repo.listMaintenanceCandidates()) {
        try {
          const payments = await svc.repo.listPayments(quote.quoteNumber);
          const stages = M.stageStates(quote, payments, nowMs);
          const offer = M.maintenanceOffer(quote, stages);
          if (!offer || offer.sentAt || !offer.dueAt || Date.parse(offer.dueAt) > nowMs) continue;
          if (!quote.clientEmail) {
            failed += 1;
            context.log.error(`quote-maintenance-due: ${quote.quoteNumber} has no client email`);
            continue;
          }
          const result = await sendMaintenanceOffer(svc, quote, stages);
          if (result.ok) sent += 1;
          else {
            failed += 1;
            context.log.error(`quote-maintenance-due: ${quote.quoteNumber}: ${result.error}`);
          }
        } catch (err) {
          // One bad quote must not stop the others.
          failed += 1;
          context.log.error(
            `quote-maintenance-due: ${quote.quoteNumber}: ${err && (err.stack || err.message)}`,
          );
        }
      }
      let pruned = null;
      try {
        // Each getScope returns its own kind's record (a deleted one is null).
        // A getScope that throws (a Cosmos 429 on readInvoice, say) ends the
        // whole pass; the catch below logs it and tomorrow's run tries again.
        pruned = await pruneAcrossSchemes({
          locks: svc.locks,
          nowMs,
          owners: [
            { access: quoteAccess, getScope: (quoteId) => svc.repo.get(quoteId) },
            { access: invoiceAccess, getScope: (invoiceId) => svc.invoices.readInvoice(invoiceId) },
          ],
        });
      } catch (err) {
        context.log.error(
          `quote-maintenance-due: lock clean-up: ${err && (err.stack || err.message)}`,
        );
      }
      return send(context, 200, { sent, failed, pruned });
    } catch (err) {
      return handleError(context, err, "quote-maintenance-due");
    }
  };
}

module.exports = createHandler({
  services: () => ({ ...createServices(), invoices: createCosmosInvoiceStore(getDatabase()) }),
  secret: () => process.env.CRON_SECRET,
});
module.exports.createHandler = createHandler;
