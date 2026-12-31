/* global module */
// Fund balances on the server: a copy of fundBalances in
// src/utils/finance/ledger.ts, shared by plan.js and moneyPlan.js.

function fundDeltas(t) {
  switch (t.type) {
    case "deposit":
    case "opening":
      return [[t.fundId, t.amountMinor]];
    case "withdrawal":
    case "fund_spend":
      return [[t.fundId, -t.amountMinor]];
    case "transfer":
      return [
        [t.fundId, -t.amountMinor],
        [t.toFundId, t.amountMinor],
      ];
    default:
      return [];
  }
}

function fundBalances(txns) {
  const out = new Map();
  for (const t of txns)
    for (const [fundId, delta] of fundDeltas(t)) out.set(fundId, (out.get(fundId) ?? 0) + delta);
  return out;
}

module.exports = { fundBalances };
