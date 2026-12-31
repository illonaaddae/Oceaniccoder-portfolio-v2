/* global module, require */
// The monthly money plan on the server, for the payday plan in plan.js: a
// copy of activeMoneyPlan, effectivePots and ROLE_LINE in
// src/utils/finance/moneyPlan.ts. The plans in plan.test.ts are worked out
// both ways and must match.

const { fundBalances } = require("./ledger");

const ROLE_LINE = {
  rent: "rent",
  emergency: "savings",
  bills: "bills",
  transport: "transport",
  upkeep: "upkeep",
  personal: "upkeep",
  goal: "setAside",
  invest: "shortTerm",
};

/** The plan in force for a month: the latest one starting on or before it. */
function activeMoneyPlan(plans, month) {
  return (
    plans
      .filter((p) => p.startsOn <= month)
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0] ?? null
  );
}

/** Whether an emergency pot's fund has reached the pot's target. */
function isFull(pot, balances) {
  return (
    pot.targetMinor > 0 && pot.fundId !== "" && (balances.get(pot.fundId) ?? 0) >= pot.targetMinor
  );
}

/** The pots as payday pays them: a full emergency pot's money goes to investing. */
function effectivePots(plan, data) {
  const balances = fundBalances(data.txns);
  const pots = plan.pots.map((p) => ({ ...p }));
  const invest = pots.find((p) => p.role === "invest");
  if (!invest) return pots;
  for (const p of pots) {
    if (p.role !== "emergency" || !isFull(p, balances)) continue;
    invest.monthlyMinor += p.monthlyMinor;
    p.monthlyMinor = 0;
  }
  return pots;
}

module.exports = { ROLE_LINE, activeMoneyPlan, effectivePots };
