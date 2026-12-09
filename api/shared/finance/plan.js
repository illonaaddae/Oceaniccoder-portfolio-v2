/* global module */
// The payday plan on the server, for the payday brief (which the daily job
// writes with no browser open). A line-for-line copy of paydayPlan and
// rentStatus in src/utils/finance/plan.ts. Every plan in plan.test.ts is worked
// out both ways and must match, so a change made to only one of them fails.

const AVERAGE_MONTHS = 3;
const MIN_RECORDED_MONTHS = 2;
const LOOKBACK_MONTHS = 12;

const monthOf = (date) => date.slice(0, 7);

function addMonths(month, n) {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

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

const isTransport = (t, profile) =>
  t.category.trim().toLowerCase() === profile.transportCategory.trim().toLowerCase();

function livingAverages(txns, profile, month) {
  const earliest = addMonths(month, -LOOKBACK_MONTHS);
  const byMonth = new Map();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    const m = monthOf(t.date);
    if (m >= month || m < earliest) continue;
    const sums = byMonth.get(m) ?? { transport: 0, upkeep: 0 };
    if (isTransport(t, profile)) sums.transport += t.amountMinor;
    else sums.upkeep += t.amountMinor;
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
  const living = livingAverages(data.txns, profile, averagesBefore(month, today));
  const room = salaryFor(profile, month) - living.transportMinor - living.upkeepMinor;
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
  const living = livingAverages(data.txns, profile, averagesBefore(month, today));
  const overrides = data.plans.find((p) => p.month === month)?.overrides ?? {};
  const balances = fundBalances(data.txns);

  const emergencyFunds = data.funds.filter((f) => f.group === "emergency" && !f.archived);
  const rentFund = data.funds.find((f) => f.id === profile.rentFundId);
  const monthlyLiving =
    Math.round((rentFund?.targetMinor ?? 0) / 12) + living.transportMinor + living.upkeepMinor;
  const emergency = {
    targetMinor: profile.emergencyMonths * monthlyLiving,
    balanceMinor: emergencyFunds.reduce((acc, f) => acc + (balances.get(f.id) ?? 0), 0),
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

  const fixed = [];
  if (rent && !rent.needsSetup && rent.paydaysLeft > 0)
    fixed.push(line("rent", "Rent top-up", rent.perPaydayMinor, rent.fundId, overrides.rentMinor));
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

  const wanted = new Map(fixed.map((l) => [l.key, l.amountMinor]));
  let deficit = sumOf(fixed) - salaryMinor;
  for (const key of ["savings", "upkeep", "transport"]) {
    if (deficit <= 0) break;
    const l = fixed.find((x) => x.key === key);
    const cut = Math.min(l.amountMinor, deficit);
    if (cut > 0) l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
  }
  const shortfallMinor =
    Math.max(0, deficit) +
    fixed
      .filter((l) => l.key !== "savings")
      .reduce((acc, l) => acc + (wanted.get(l.key) - l.amountMinor), 0);

  const invest = Math.max(0, salaryMinor - sumOf(fixed));
  const shortTerm = Math.round((invest * profile.shortTermSharePct) / 100);
  const lines = [
    ...fixed,
    line("shortTerm", "Short-term", shortTerm, profile.shortTermFundId),
    line("longTerm", "Long-term", invest - shortTerm, profile.longTermFundId),
  ];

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
    basedOnMonths: living.basedOnMonths,
  };
}

module.exports = { paydayPlan, rentStatus, paydayOn, nextPaydayMonth, fundBalances, monthOf };
