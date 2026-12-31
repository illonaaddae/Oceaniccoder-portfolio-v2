/* global module, require */
// The payday plan on the server, for the payday brief (which the daily job
// writes with no browser open). A line-for-line copy of paydayPlan and
// rentStatus in src/utils/finance/plan.ts. Every plan in plan.test.ts is worked
// out both ways and must match, so a change made to only one of them fails.

const { fundBalances } = require("./ledger");
const { activeMoneyPlan, effectivePots, ROLE_LINE } = require("./moneyPlan");

const AVERAGE_MONTHS = 3;
const MIN_RECORDED_MONTHS = 2;
const LOOKBACK_MONTHS = 12;

const monthOf = (date) => date.slice(0, 7);

function addMonths(month, n) {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

function salaryFor(profile, month) {
  let amount = 0;
  for (const s of profile.salaries) if (s.from <= month) amount = s.amountMinor;
  return amount;
}

function paydayOn(profile, month) {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(profile.payday, lastDay)).padStart(2, "0")}`;
}

const averagesBefore = (month, today) => (month < monthOf(today) ? month : monthOf(today));

function nextPaydayMonth(profile, today) {
  const month = monthOf(today);
  return today <= paydayOn(profile, month) ? month : addMonths(month, 1);
}

const norm = (category) => category.trim().toLowerCase();
const isTransport = (t, profile) => norm(t.category) === norm(profile.transportCategory);
const activeBills = (bills) => (bills ?? []).filter((b) => !b.archived);

function livingAverages(txns, profile, month, bills = []) {
  const earliest = addMonths(month, -LOOKBACK_MONTHS);
  const billCategories = new Set(activeBills(bills).map((b) => norm(b.category)));
  const byMonth = new Map();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    const m = monthOf(t.date);
    if (m >= month || m < earliest) continue;
    const sums = byMonth.get(m) ?? { transport: 0, upkeep: 0 };
    if (isTransport(t, profile)) sums.transport += t.amountMinor;
    else if (!billCategories.has(norm(t.category))) sums.upkeep += t.amountMinor;
    byMonth.set(m, sums);
  }
  const recent = [...byMonth.keys()]
    .sort()
    .reverse()
    .slice(0, AVERAGE_MONTHS)
    .map((m) => byMonth.get(m));
  if (recent.length < MIN_RECORDED_MONTHS)
    return {
      transportMinor: profile.startTransportMinor,
      upkeepMinor: profile.startUpkeepMinor,
      basedOnMonths: recent.length,
    };
  const avg = (pick) => Math.round(recent.reduce((acc, s) => acc + pick(s), 0) / recent.length);
  return {
    transportMinor: avg((s) => s.transport),
    upkeepMinor: avg((s) => s.upkeep),
    basedOnMonths: recent.length,
  };
}

function paydaysBetween(profile, today, renewsOn) {
  let count = 0;
  for (let m = monthOf(today); m <= monthOf(renewsOn); m = addMonths(m, 1)) {
    const day = paydayOn(profile, m);
    if (day >= today && day < renewsOn) count++;
  }
  return count;
}

const ceilCedi = (minor) => Math.ceil(minor / 100) * 100;
const sumOf = (items) => items.reduce((a, e) => a + e.amountMinor, 0);
const billsTotal = (bills) => sumOf(activeBills(bills));

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

function inflatedTarget(fund, today) {
  const pct = fund.inflationPct ?? 0;
  if (pct <= 0 || !fund.targetDate || fund.targetDate <= today) return fund.targetMinor;
  const years = daysBetween(today, fund.targetDate) / 365.25;
  return ceilCedi(fund.targetMinor * Math.pow(1 + pct / 100, years));
}

function setAsideParts(funds, balances, profile, today) {
  const wanted = (f) => {
    const saved = balances.get(f.id) ?? 0;
    if (f.targetMinor > 0 && f.targetDate) {
      const need = Math.max(0, inflatedTarget(f, today) - saved);
      if (f.targetDate < today || need === 0) return 0;
      const paydays = paydaysBetween(profile, today, f.targetDate);
      return paydays > 0 ? ceilCedi(need / paydays) : 0;
    }
    const need = Math.max(0, f.targetMinor - saved);
    return f.targetMinor > 0 ? Math.min(f.monthlyMinor, need) : f.monthlyMinor;
  };
  const dated = (f) => (f.targetMinor > 0 && f.targetDate ? f.targetDate : "9999-99-99");
  return (
    funds
      // A fund the plan already pays as rent or a pot isn't paid twice.
      .filter(
        (f) =>
          f.group === "goal" &&
          !f.archived &&
          ![profile.rentFundId, profile.shortTermFundId, profile.longTermFundId].includes(f.id),
      )
      .sort(
        (a, b) =>
          (a.priority ?? 2) - (b.priority ?? 2) ||
          dated(a).localeCompare(dated(b)) ||
          a.sort - b.sort ||
          a.name.localeCompare(b.name),
      )
      .map((f) => ({ fundId: f.id, label: f.name, amountMinor: wanted(f), wantedMinor: wanted(f) }))
      .filter((p) => p.amountMinor > 0)
  );
}

function cedisFor(entry, rates = []) {
  if (entry.currency !== "USD" || entry.amountMinor > 0 || !entry.foreignMinor)
    return { amountMinor: entry.amountMinor };
  const latest = rates.length ? rates[rates.length - 1] : null;
  if (!latest) return { amountMinor: 0 };
  return {
    amountMinor: Math.floor(entry.foreignMinor * latest.usd),
    convertedAt: { rate: latest.usd, day: latest.day },
  };
}

function rentStatus(data, profile, today) {
  const fund = data.funds.find((f) => f.id === profile.rentFundId);
  if (!profile.rentFundId || !fund || fund.archived) return null;
  const balanceMinor = fundBalances(data.txns).get(fund.id) ?? 0;
  const renewsOn = fund.targetDate || null;
  const base = { fundId: fund.id, targetMinor: fund.targetMinor, renewsOn, balanceMinor };
  if (!renewsOn || fund.targetMinor <= 0 || renewsOn < today)
    return {
      ...base,
      countedExpectedMinor: 0,
      late: [],
      stillNeededMinor: Math.max(0, fund.targetMinor - balanceMinor),
      paydaysLeft: 0,
      perPaydayMinor: 0,
      perPaydayWithoutLateMinor: 0,
      atRisk: false,
      needsSetup: true,
    };

  const priced = data.expected.map((e) => ({
    ...e,
    amountMinor: cedisFor(e, data.rates).amountMinor,
  }));
  const counted = priced.filter(
    (e) =>
      e.status === "expected" &&
      e.amountMinor > 0 &&
      e.depositFundId === fund.id &&
      (e.expectedDate || e.sitePaidOn || "") !== "" &&
      (e.expectedDate || e.sitePaidOn || "") <= renewsOn,
  );
  const late = counted.filter((e) => e.expectedDate < today && !e.sitePaidOn);
  const countedExpectedMinor = sumOf(counted);
  const stillNeededMinor = Math.max(0, fund.targetMinor - balanceMinor - countedExpectedMinor);
  const withoutLate = Math.max(
    0,
    fund.targetMinor - balanceMinor - (countedExpectedMinor - sumOf(late)),
  );
  const paydaysLeft = paydaysBetween(profile, today, renewsOn);
  const perPayday = (need) => (paydaysLeft > 0 ? ceilCedi(need / paydaysLeft) : need);
  const perPaydayMinor = perPayday(stillNeededMinor);

  const month = nextPaydayMonth(profile, today);
  const living = livingAverages(data.txns, profile, averagesBefore(month, today), data.bills);
  const room =
    salaryFor(profile, month) - billsTotal(data.bills) - living.transportMinor - living.upkeepMinor;
  const atRisk =
    (late.length > 0 && withoutLate > 0) ||
    (stillNeededMinor > 0 && (paydaysLeft === 0 || perPaydayMinor > room));

  return {
    ...base,
    countedExpectedMinor,
    late,
    stillNeededMinor,
    paydaysLeft,
    perPaydayMinor,
    perPaydayWithoutLateMinor: perPayday(withoutLate),
    atRisk,
    needsSetup: false,
  };
}

function paydayPlan(data, profile, month, today) {
  const salaryMinor = salaryFor(profile, month);
  const rent = rentStatus(data, profile, today);
  const living = livingAverages(data.txns, profile, averagesBefore(month, today), data.bills);
  const overrides = data.plans.find((p) => p.month === month)?.overrides ?? {};
  const balances = fundBalances(data.txns);
  const bills = billsTotal(data.bills);

  const emergencyFunds = data.funds.filter((f) => f.group === "emergency" && !f.archived);
  const rentFund = data.funds.find((f) => f.id === profile.rentFundId);
  const monthlyCostsMinor =
    Math.round((rentFund?.targetMinor ?? 0) / 12) +
    bills +
    living.transportMinor +
    living.upkeepMinor;
  const emergencyBalance = emergencyFunds.reduce((acc, f) => acc + (balances.get(f.id) ?? 0), 0);
  const moneyPlan = activeMoneyPlan(data.moneyPlans ?? [], month);
  const emergencyPotTarget =
    moneyPlan?.pots.find((p) => p.role === "emergency" && p.targetMinor > 0)?.targetMinor ?? 0;
  const emergency = {
    targetMinor: emergencyPotTarget || profile.emergencyMonths * monthlyCostsMinor,
    balanceMinor: emergencyBalance,
    monthlyCostsMinor,
    monthsCovered:
      monthlyCostsMinor > 0 ? Math.floor((emergencyBalance * 10) / monthlyCostsMinor) / 10 : 0,
  };

  const line = (key, label, suggestedMinor, fundId, override) => ({
    key,
    label,
    suggestedMinor,
    amountMinor: override ?? suggestedMinor,
    overridden: override !== undefined,
    reducedFromMinor: null,
    fundId,
  });

  if (moneyPlan) {
    // A line with no pots pays into the profile's fund for it, as before the plan.
    const profileFund = {
      rent: profile.rentFundId,
      savings: emergencyFunds.length === 1 ? emergencyFunds[0].id : "",
      shortTerm: profile.shortTermFundId,
    };
    const lines = potLines(moneyPlan, data, overrides, profileFund, line);
    lines.push(line("longTerm", "Long-term", 0, profile.longTermFundId));
    const shortfallMinor = fitToSalary(lines, moneyPlan.salaryMinor);
    const planRent =
      rent && !rent.needsSetup
        ? {
            ...rent,
            atRisk:
              (rent.late.length > 0 && rent.perPaydayWithoutLateMinor > 0) ||
              (rent.paydaysLeft === 0 && rent.stillNeededMinor > 0),
          }
        : rent;
    return finish(
      moneyPlan.salaryMinor,
      lines,
      shortfallMinor,
      planRent,
      emergency,
      living.basedOnMonths,
    );
  }

  const fixed = [];
  if (rent && !rent.needsSetup && rent.paydaysLeft > 0)
    fixed.push(line("rent", "Rent top-up", rent.perPaydayMinor, rent.fundId, overrides.rentMinor));
  if (bills > 0) fixed.push(line("bills", "Bills and utilities", bills, ""));
  fixed.push(line("transport", "Transport", living.transportMinor, "", overrides.transportMinor));
  fixed.push(line("upkeep", "Upkeep", living.upkeepMinor, "", overrides.upkeepMinor));
  const savingsSuggested = Math.min(
    Math.round((salaryMinor * profile.savingsSharePct) / 100),
    Math.max(0, emergency.targetMinor - emergency.balanceMinor),
  );
  fixed.push(
    line(
      "savings",
      "Savings",
      savingsSuggested,
      emergencyFunds.length === 1 ? emergencyFunds[0].id : "",
      overrides.savingsMinor,
    ),
  );
  const parts = setAsideParts(data.funds, balances, profile, today);
  if (parts.length > 0) fixed.push({ ...line("setAside", "Set aside", sumOf(parts), ""), parts });

  const wanted = new Map(fixed.map((l) => [l.key, l.amountMinor]));
  let deficit = sumOf(fixed) - salaryMinor;
  for (const key of ["setAside", "savings", "upkeep", "transport"]) {
    if (deficit <= 0) break;
    const l = fixed.find((x) => x.key === key);
    if (!l) continue;
    const cut = Math.min(l.amountMinor, deficit);
    if (cut > 0) l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
    let left = cut;
    for (const part of [...(l.parts ?? [])].reverse()) {
      const take = Math.min(part.amountMinor, left);
      part.amountMinor -= take;
      left -= take;
    }
  }
  const shortfallMinor =
    Math.max(0, deficit) +
    fixed
      .filter((l) => l.key !== "savings" && l.key !== "setAside")
      .reduce((acc, l) => acc + (wanted.get(l.key) - l.amountMinor), 0);

  const invest = Math.max(0, salaryMinor - sumOf(fixed));
  const shortTerm = Math.round((invest * profile.shortTermSharePct) / 100);
  const lines = [
    ...fixed,
    line("shortTerm", "Short-term", shortTerm, profile.shortTermFundId),
    line("longTerm", "Long-term", invest - shortTerm, profile.longTermFundId),
  ];

  return finish(salaryMinor, lines, shortfallMinor, rent, emergency, living.basedOnMonths);
}

function finish(salaryMinor, lines, shortfallMinor, rent, emergency, basedOnMonths) {
  const rentLine = lines.find((l) => l.key === "rent");
  const rentLineShortMinor =
    rent && rentLine ? Math.max(0, rent.perPaydayMinor - rentLine.amountMinor) : 0;

  return {
    salaryMinor,
    lines,
    shortfallMinor,
    rent: rent && rentLineShortMinor > 0 ? { ...rent, atRisk: true } : rent,
    rentLineShortMinor,
    emergency,
    basedOnMonths,
  };
}

const POT_LINES = [
  ["rent", "Rent"],
  ["bills", "Bills and utilities"],
  ["transport", "Transport"],
  ["upkeep", "Upkeep"],
  ["savings", "Savings"],
  ["setAside", "Set aside"],
  ["shortTerm", "Investing"],
];

const OVERRIDE_OF = {
  rent: "rentMinor",
  transport: "transportMinor",
  upkeep: "upkeepMinor",
  savings: "savingsMinor",
};

function potLines(moneyPlan, data, overrides, profileFund, line) {
  const pots = effectivePots(moneyPlan, data);
  const lines = [];
  for (const [key, label] of POT_LINES) {
    const mine = pots.filter((p) => ROLE_LINE[p.role] === key);
    const field = OVERRIDE_OF[key];
    const override = field ? overrides[field] : undefined;
    const total = mine.reduce((acc, p) => acc + p.monthlyMinor, 0);
    if (total <= 0 && override === undefined && key !== "shortTerm") continue;
    const l = {
      ...line(
        key,
        label,
        total,
        mine.length > 0 ? sharedFund(mine) : (profileFund[key] ?? ""),
        override,
      ),
      pots: mine.map((p) => ({
        potId: p.id,
        name: p.name,
        amountMinor: p.monthlyMinor,
        fundId: p.fundId,
      })),
    };
    spreadOverPots(l);
    if (key === "setAside")
      l.parts = goalParts(l.pots, new Map(mine.map((p) => [p.id, p.monthlyMinor])));
    lines.push(l);
  }
  return lines;
}

const goalParts = (pots, wanted) =>
  pots
    .filter((p) => p.fundId && (wanted.get(p.potId) ?? 0) > 0)
    .map((p) => ({
      fundId: p.fundId,
      label: p.name,
      amountMinor: p.amountMinor,
      wantedMinor: wanted.get(p.potId) ?? 0,
    }));

function spreadOverPots(l) {
  const pots = l.pots ?? [];
  const held = pots.reduce((acc, p) => acc + p.amountMinor, 0);
  if (pots.length === 0 || held === l.amountMinor) return;
  const shares = pots.map((p) =>
    held > 0 ? Math.floor((l.amountMinor * p.amountMinor) / held) : 0,
  );
  const largest = pots.reduce(
    (best, p, i) => (p.amountMinor > pots[best].amountMinor ? i : best),
    0,
  );
  shares[largest] += l.amountMinor - shares.reduce((a, b) => a + b, 0);
  pots.forEach((p, i) => (p.amountMinor = shares[i]));
}

function fitToSalary(lines, salaryMinor) {
  const invest = lines.find((l) => l.key === "shortTerm");
  let deficit = sumOf(lines) - salaryMinor;
  if (deficit < 0) {
    invest.amountMinor -= deficit;
    spreadOverPots(invest);
    return 0;
  }
  for (const key of ["shortTerm", "setAside", "savings"]) {
    if (deficit <= 0) break;
    const l = lines.find((x) => x.key === key);
    if (!l) continue;
    const cut = Math.min(l.amountMinor, deficit);
    if (cut <= 0) continue;
    l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
    if (key !== "setAside") {
      spreadOverPots(l);
      continue;
    }
    const wanted = new Map((l.pots ?? []).map((p) => [p.potId, p.amountMinor]));
    let left = cut;
    for (const p of [...(l.pots ?? [])].reverse()) {
      const take = Math.min(p.amountMinor, left);
      p.amountMinor -= take;
      left -= take;
    }
    l.parts = goalParts(l.pots ?? [], wanted);
  }
  return Math.max(0, deficit);
}

const sharedFund = (pots) =>
  pots.length > 0 && pots.every((p) => p.fundId === pots[0].fundId) ? pots[0].fundId : "";

module.exports = {
  paydayPlan,
  rentStatus,
  inflatedTarget,
  paydayOn,
  nextPaydayMonth,
  fundBalances,
  monthOf,
};
