// Personal finance records: validation and the ledger rules the server enforces.
//
// Every amount is an integer number of pesewas (minor units), so sums never
// drift. Balances are never stored: a fund's balance is derived from its
// transactions every time, which is what stops a deposit being counted twice.
//
// Transaction types, and what each one moves:
//   income      outside → cash        (salary, client payment, bonus, gift)
//   expense     cash → outside        (food, transport, ...)
//   deposit     cash → fund
//   withdrawal  fund → cash
//   transfer    fund → another fund
//   fund_spend  fund → outside        (rent paid from the rent fund, a purchase)
//   opening     outside → fund        (a balance that existed before tracking began)

const { HttpError } = require("../http");
const { SCOPE } = require("../personal");
const FUND_GROUPS = ["wealth", "emergency", "rent", "goal"];
const TXN_TYPES = [
  "income",
  "expense",
  "deposit",
  "withdrawal",
  "transfer",
  "fund_spend",
  "opening",
];
const EXPECTED_STATUSES = ["expected", "received", "cancelled"];
const FUND_OUT_TYPES = new Set(["withdrawal", "transfer", "fund_spend"]);
const NEEDS_FUND = new Set(["deposit", "withdrawal", "transfer", "fund_spend", "opening"]);
// GH₵ 100 million: far above any real amount, low enough to stay an exact integer.
const MAX_MINOR = 10_000_000_000;

/** "GH₵ 1,250.00", the format the Finance screens use (formatMinor in src/utils/quoteMath.ts). */
function cedis(minorUnits) {
  const major = minorUnits / 100;
  return `GH₵ ${major.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function invalid(message) {
  return new HttpError(400, message);
}

function text(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw invalid(`${label} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw invalid(`${label} is required.`);
  if (trimmed.length > max) throw invalid(`${label} must be ${max} characters or fewer.`);
  return trimmed;
}

function minor(value, label, { positive = false } = {}) {
  if (!Number.isInteger(value) || value < 0 || value > MAX_MINOR)
    throw invalid(`${label} must be a whole number of pesewas from 0 to ${MAX_MINOR}.`);
  if (positive && value === 0) throw invalid(`${label} must be more than zero.`);
  return value;
}

function isRealDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function date(value, label, { required = true } = {}) {
  if (!required && (value === undefined || value === null || value === "")) return "";
  if (!isRealDate(value)) throw invalid(`${label} must be a date like 2027-01-31.`);
  return value;
}

function month(value, label) {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw invalid(`${label} must be a month like 2027-01.`);
  return value;
}

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw invalid(`${label} must be one of: ${allowed.join(", ")}.`);
  return value;
}

function id(value, label) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value))
    throw invalid(`${label} is not a valid id.`);
  return value;
}

/** True when an editor saw no record where it is saving; anything but true or absent is refused. */
function expectsNew(value) {
  if (value === undefined || value === null) return false;
  if (value !== true) throw invalid("This form's state is not valid. Cancel and open it again.");
  return true;
}

/**
 * The `updatedAt` of the record an edit form opened on, or null when the
 * write sent none (every create, and changes made from the current screen).
 */
function openedAt(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !value || value.length > 40)
    throw invalid("The time this form opened is not valid. Cancel and open it again.");
  return value;
}

function list(value, label, max) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalid(`${label} must be a list.`);
  if (value.length > max) throw invalid(`${label} can have at most ${max} entries.`);
  return value;
}

function parseItem(raw, index) {
  if (!raw || typeof raw !== "object") throw invalid(`Item ${index + 1} is not valid.`);
  const label = `Item ${index + 1}`;
  const item = {
    id: id(raw.id, `${label} id`),
    name: text(raw.name, `${label} name`, 60, { required: true }),
    budgetMinor: minor(raw.budgetMinor, `${label} budget`),
    ceilingMinor: minor(raw.ceilingMinor ?? raw.budgetMinor, `${label} ceiling`),
    boughtMinor: raw.boughtMinor == null ? null : minor(raw.boughtMinor, `${label} price paid`),
    boughtOn: date(raw.boughtOn, `${label} purchase date`, { required: false }),
  };
  if (item.ceilingMinor < item.budgetMinor)
    throw invalid(`${label}: the ceiling can't be below the budget.`);
  return item;
}

const GOAL_PRIORITIES = [1, 2, 3];
const MAX_INFLATION_PCT = 30;

/** A goal's yearly inflation: 0 to 30 with at most one decimal; absent is 0 (off). */
function inflationPct(value) {
  if (value === undefined || value === null) return 0;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_INFLATION_PCT ||
    Math.round(value * 10) / 10 !== value
  )
    throw invalid(`Inflation must be 0 to ${MAX_INFLATION_PCT}%, with at most one decimal.`);
  return value;
}

/**
 * The editable fields of a fund. Priority and inflation are checked for any
 * fund but kept only on goals; other funds, and a goal saved without them,
 * get normal priority and no inflation.
 */
function parseFund(input) {
  const items = list(input.items, "Items", 30).map(parseItem);
  const priority =
    input.priority === undefined ? 2 : oneOf(input.priority, GOAL_PRIORITIES, "Priority");
  const inflation = inflationPct(input.inflationPct);
  const goal = input.group === "goal";
  return {
    name: text(input.name, "Name", 60, { required: true }),
    group: oneOf(input.group, FUND_GROUPS, "Group"),
    targetMinor: minor(input.targetMinor ?? 0, "Target"),
    targetDate: date(input.targetDate, "Target date", { required: false }),
    monthlyMinor: minor(input.monthlyMinor ?? 0, "Monthly contribution"),
    // As long as an institution name can be (institutions.js), so any listed one fits.
    institution: text(input.institution, "Held at", 80),
    notes: text(input.notes, "Notes", 500),
    archived: input.archived === true,
    sort: Number.isInteger(input.sort) && Math.abs(input.sort) <= 10_000 ? input.sort : 0,
    items,
    priority: goal ? priority : 2,
    inflationPct: goal ? inflation : 0,
  };
}

/** The fields of a transaction, before the balance checks. */
function parseTxn(input) {
  const type = oneOf(input.type, TXN_TYPES, "Type");
  const txn = {
    type,
    date: date(input.date, "Date"),
    amountMinor: minor(input.amountMinor, "Amount", { positive: true }),
    fundId: NEEDS_FUND.has(type) ? id(input.fundId, "Fund") : "",
    toFundId: type === "transfer" ? id(input.toFundId, "Destination fund") : "",
    category: text(input.category, "Category", 40),
    note: text(input.note, "Note", 200),
  };
  if (type === "transfer" && txn.fundId === txn.toFundId)
    throw invalid("A transfer needs two different funds.");
  return txn;
}

function parseBudget(input) {
  const lines = list(input.lines, "Lines", 30).map((raw, i) => {
    if (!raw || typeof raw !== "object") throw invalid(`Line ${i + 1} is not valid.`);
    return {
      id: id(raw.id, `Line ${i + 1} id`),
      label: text(raw.label, `Line ${i + 1} label`, 60, { required: true }),
      amountMinor: minor(raw.amountMinor, `Line ${i + 1} amount`),
      fundId: raw.fundId ? id(raw.fundId, `Line ${i + 1} fund`) : "",
    };
  });
  // Spending is matched to a line by category ignoring case, so two lines
  // that differ only in case would both count the same spending.
  const seen = new Map();
  for (const line of lines.filter((l) => !l.fundId)) {
    const key = line.label.trim().toLowerCase();
    if (seen.has(key))
      throw invalid(
        `"${seen.get(key)}" and "${line.label.trim()}" are the same category. Use one line.`,
      );
    seen.set(key, line.label.trim());
  }
  return {
    month: month(input.month, "Starts in"),
    netIncomeMinor: minor(input.netIncomeMinor, "Take-home pay"),
    lines,
  };
}

const POT_ROLES = [
  "rent",
  "emergency",
  "bills",
  "transport",
  "upkeep",
  "personal",
  "goal",
  "invest",
];
const POT_LOCATIONS = ["achieve", "bank", "cash", "momo"];
const DEFAULT_RAISE = { savingsPct: 50, livingPct: 30, personalPct: 20 };
/** The most funds a plan's pots pay into: a payday's deposit limit. */
const MAX_PLAN_FUNDS = 12;

function parsePot(raw, index) {
  const label = `Pot ${index + 1}`;
  if (!raw || typeof raw !== "object") throw invalid(`${label} is not valid.`);
  if (typeof raw.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(raw.id))
    throw invalid(`${label} id is not valid.`);
  return {
    id: raw.id,
    name: text(raw.name, `${label} name`, 60, { required: true }),
    role: oneOf(raw.role, POT_ROLES, `${label} role`),
    monthlyMinor: minor(raw.monthlyMinor, `${label} amount`),
    location: oneOf(raw.location, POT_LOCATIONS, `${label} location`),
    fundId: raw.fundId ? id(raw.fundId, `${label} fund`) : "",
    targetMinor: minor(raw.targetMinor, `${label} target`),
    dueDate: date(raw.dueDate, `${label} due date`, { required: false }),
    everyMonths: wholeNumber(raw.everyMonths, `${label} repeat`, 0, 24),
  };
}

/** How a raise is shared out: three whole percentages that make 100. */
function parseRaiseRule(raw) {
  const rule = raw ?? DEFAULT_RAISE;
  const parsed = {
    savingsPct: wholeNumber(rule.savingsPct, "Savings share of a raise", 0, 100),
    livingPct: wholeNumber(rule.livingPct, "Living share of a raise", 0, 100),
    personalPct: wholeNumber(rule.personalPct, "Personal share of a raise", 0, 100),
  };
  if (parsed.savingsPct + parsed.livingPct + parsed.personalPct !== 100)
    throw invalid("The raise shares must add up to 100.");
  return parsed;
}

/** A monthly money plan: fixed pots that add up to the salary exactly. */
function parseMoneyPlan(input) {
  const startsOn = month(input.startsOn, "Starts in");
  const salaryMinor = minor(input.salaryMinor, "Salary", { positive: true });
  const pots = list(input.pots, "Pots", 30).map(parsePot);
  if (pots.length === 0) throw invalid("Add at least one pot.");
  const seen = new Set();
  for (const pot of pots) {
    if (seen.has(pot.id)) throw invalid(`Two pots have the id "${pot.id}".`);
    seen.add(pot.id);
  }
  // A payday takes at most 12 deposits (parsePaydayDeposits), one per fund.
  const funds = new Set(pots.map((pot) => pot.fundId).filter(Boolean));
  if (funds.size > MAX_PLAN_FUNDS)
    throw invalid(`A plan can pay into at most ${MAX_PLAN_FUNDS} funds.`);
  const total = pots.reduce((sum, pot) => sum + pot.monthlyMinor, 0);
  if (total !== salaryMinor)
    throw invalid(`The pots add up to ${cedis(total)} but the salary is ${cedis(salaryMinor)}.`);
  return {
    startsOn,
    salaryMinor,
    pots,
    raiseRule: parseRaiseRule(input.raiseRule),
    gigRule: {
      investPct: wholeNumber(input.gigRule?.investPct ?? 50, "Invest share of gig money", 50, 100),
    },
  };
}

/**
 * The fields the owner edits on expected income. A USD client payment may
 * keep 0 cedis (`allowZero`) until she enters what it will be in cedis.
 */
function parseExpected(input, { allowZero = false } = {}) {
  return {
    source: text(input.source, "Source", 80, { required: true }),
    amountMinor: minor(input.amountMinor, "Amount", { positive: !allowZero }),
    expectedDate: date(input.expectedDate, "Expected date", { required: false }),
    note: text(input.note, "Note", 200),
  };
}

/**
 * How received money is shared between funds: up to 5 lines, each a
 * different fund and more than zero, together no more than what arrived.
 * What isn't split stays as cash.
 */
function parseSplits(raw, amountMinor) {
  const splits = list(raw, "Split", 5).map((line, i) => {
    if (!line || typeof line !== "object") throw invalid(`Split line ${i + 1} is not valid.`);
    return {
      fundId: id(line.fundId, `Split line ${i + 1} fund`),
      amountMinor: minor(line.amountMinor, `Split line ${i + 1}`, { positive: true }),
    };
  });
  if (new Set(splits.map((s) => s.fundId)).size !== splits.length)
    throw invalid("Each fund can appear in the split only once.");
  if (splits.reduce((sum, s) => sum + s.amountMinor, 0) > amountMinor)
    throw invalid("The split adds up to more than what arrived.");
  return splits;
}

/**
 * A payday's deposits into its pots: rent, emergency, each goal and the two
 * investment pots, so up to 12 lines. Each fund once; together no more than
 * the salary, and what isn't put into a pot stays as cash.
 */
function parsePaydayDeposits(
  raw,
  amountMinor,
  overMessage = "The pots add up to more than the salary.",
) {
  const deposits = list(raw, "Deposit", 12).map((line, i) => {
    if (!line || typeof line !== "object") throw invalid(`Deposit ${i + 1} is not valid.`);
    return {
      fundId: id(line.fundId, `Deposit ${i + 1} fund`),
      amountMinor: minor(line.amountMinor, `Deposit ${i + 1}`, { positive: true }),
    };
  });
  if (new Set(deposits.map((d) => d.fundId)).size !== deposits.length)
    throw invalid("Each fund can take one deposit per payday.");
  if (deposits.reduce((sum, d) => sum + d.amountMinor, 0) > amountMinor) throw invalid(overMessage);
  return deposits;
}

function wholeNumber(value, label, lo, hi) {
  if (!Number.isInteger(value) || value < lo || value > hi)
    throw invalid(`${label} must be a whole number from ${lo} to ${hi}.`);
  return value;
}

const BILL_TYPES = ["fixed", "prepaid"];

/**
 * A bill: fixed (an amount due on a day of the month) or prepaid (a monthly
 * limit for top-ups such as ECG power, data or airtime, with no due day).
 * Expenses in its category pay it; the category defaults to its name.
 */
function parseBill(input) {
  const name = text(input.name, "Name", 60, { required: true });
  const type = oneOf(input.type, BILL_TYPES, "Kind");
  return {
    name,
    type,
    amountMinor: minor(input.amountMinor, "Amount", { positive: true }),
    dueDay: type === "fixed" ? wholeNumber(input.dueDay, "Due day", 1, 31) : 0,
    // A spending category holds 40 characters, so a longer name is cut to fit.
    category: text(input.category, "Category", 40) || name.slice(0, 40).trim(),
    archived: input.archived === true,
  };
}

/** A fund id from the plan settings: "" for none, otherwise one of `funds`. */
function fundRef(value, funds, label) {
  if (value === undefined || value === null || value === "") return "";
  const fundId = id(value, label);
  if (!funds.some((f) => f.id === fundId)) throw invalid(`${label} isn't one of your funds.`);
  return fundId;
}

/**
 * The payday plan's settings: salary history (the plan uses the latest entry
 * whose `from` month is on or before the month it plans), payday, the savings
 * rule, the starting figures used until spending has been recorded, and which
 * funds are rent and the two investment pots.
 */
function parseProfile(input, funds) {
  if (!Array.isArray(input.salaries)) throw invalid("Salary must be a list.");
  const salaries = list(input.salaries, "Salary", 60).map((raw, i) => {
    if (!raw || typeof raw !== "object") throw invalid(`Salary ${i + 1} is not valid.`);
    return {
      from: month(raw.from, `Salary ${i + 1} start`),
      amountMinor: minor(raw.amountMinor, `Salary ${i + 1}`, { positive: true }),
    };
  });
  if (salaries.length === 0) throw invalid("Add your take-home salary.");
  salaries.sort((a, b) => a.from.localeCompare(b.from));
  if (salaries.some((s, i) => i > 0 && s.from === salaries[i - 1].from))
    throw invalid("Two salaries start in the same month.");
  return {
    salaries,
    payday: wholeNumber(input.payday, "Payday", 1, 31),
    savingsSharePct: wholeNumber(input.savingsSharePct, "Savings share", 0, 100),
    emergencyMonths: wholeNumber(input.emergencyMonths, "Emergency fund months", 0, 24),
    shortTermSharePct: wholeNumber(input.shortTermSharePct, "Short-term share", 0, 100),
    clientEmergencySharePct: wholeNumber(
      input.clientEmergencySharePct ?? 50,
      "Client money share to the Emergency fund",
      0,
      100,
    ),
    startTransportMinor: minor(input.startTransportMinor ?? 0, "Starting transport"),
    startUpkeepMinor: minor(input.startUpkeepMinor ?? 0, "Starting upkeep"),
    transportCategory: text(input.transportCategory, "Transport category", 40) || "Transport",
    ...slots(input, funds),
  };
}

/** The rent fund and the two pots: each one a fund of hers, and no fund in two of them. */
function slots(input, funds) {
  const refs = {
    rentFundId: fundRef(input.rentFundId, funds, "Rent fund"),
    shortTermFundId: fundRef(input.shortTermFundId, funds, "Short-term fund"),
    longTermFundId: fundRef(input.longTermFundId, funds, "Long-term fund"),
  };
  const used = Object.values(refs).filter(Boolean);
  if (new Set(used).size < used.length)
    throw invalid("Use a different fund for rent and for each pot.");
  return refs;
}

/** The funds Plan settings can create, by slot, and the kind each one is. */
const NEW_FUND_SLOTS = {
  rent: { group: "rent", ref: "rentFundId" },
  emergency: { group: "emergency", ref: null },
  shortTerm: { group: "wealth", ref: "shortTermFundId" },
  longTerm: { group: "wealth", ref: "longTermFundId" },
};

/**
 * Funds to create with the plan settings: { slot: fund fields }. The slot
 * decides the kind; only the rent fund takes a target and date. A slot that
 * also names an existing fund is refused, so nothing is created unused.
 */
function parseNewFunds(raw, input) {
  if (raw === undefined || raw === null) return [];
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid("New funds must be an object.");
  return Object.entries(raw).map(([slot, fields]) => {
    const spec = Object.hasOwn(NEW_FUND_SLOTS, slot) ? NEW_FUND_SLOTS[slot] : null;
    if (!spec) throw invalid(`${slot} isn't a fund Plan settings can create.`);
    if (!fields || typeof fields !== "object") throw invalid(`The new ${slot} fund is not valid.`);
    if (spec.ref && input[spec.ref])
      throw invalid(`Choose a fund or create one for ${slot}, not both.`);
    const fund = parseFund({
      name: fields.name,
      group: spec.group,
      targetMinor: slot === "rent" ? fields.targetMinor : 0,
      targetDate: slot === "rent" ? fields.targetDate : "",
    });
    if (slot === "rent" && fund.targetMinor <= 0)
      throw invalid("Enter the year's rent for the new Rent fund.");
    return { slot, ref: spec.ref, fund };
  });
}

const PLAN_LINES = ["rentMinor", "transportMinor", "upkeepMinor", "savingsMinor"];

/** One month's changes to the suggested payday split: any of the four lines, or none. */
function parsePlanMonth(input) {
  const raw = input.overrides ?? {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid("Changes must be an object.");
  const overrides = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!PLAN_LINES.includes(key)) throw invalid(`${key} isn't a line of the payday plan.`);
    if (value === undefined || value === null) continue;
    overrides[key] = minor(value, key);
  }
  return { month: month(input.month, "Month"), overrides };
}

/** Cash on hand: income and withdrawals in, spending and deposits out. */
function cashBalance(txns) {
  let cash = 0;
  for (const t of txns) {
    if (t.type === "income" || t.type === "withdrawal") cash += t.amountMinor;
    else if (t.type === "expense" || t.type === "deposit") cash -= t.amountMinor;
  }
  return cash;
}

/** Balance of every fund, from all transactions. Unknown funds still get a key. */
function fundBalances(txns) {
  const balances = new Map();
  const add = (fundId, delta) => balances.set(fundId, (balances.get(fundId) ?? 0) + delta);
  for (const t of txns) {
    switch (t.type) {
      case "deposit":
      case "opening":
        add(t.fundId, t.amountMinor);
        break;
      case "withdrawal":
      case "fund_spend":
        add(t.fundId, -t.amountMinor);
        break;
      case "transfer":
        add(t.fundId, -t.amountMinor);
        add(t.toFundId, t.amountMinor);
        break;
      default:
        break;
    }
  }
  return balances;
}

/**
 * Refuses a transaction that names a missing or archived fund, that pays for
 * something straight from a wealth fund, that takes more out of a fund than
 * it holds, or that sets a starting balance on a fund that already has
 * history. `others` are the existing transactions, not
 * including the one being checked.
 */
function checkTxnAgainstLedger(txn, funds, others) {
  const byId = new Map(funds.map((f) => [f.id, f]));
  for (const fundId of [txn.fundId, txn.toFundId].filter(Boolean)) {
    const fund = byId.get(fundId);
    if (!fund) throw invalid("That fund doesn't exist.");
    if (fund.archived) throw invalid(`${fund.name} is archived. Restore it first.`);
  }
  // Wealth is never spent from directly: it comes out to cash first, so the
  // totals show it as no longer saved before it is spent.
  if (txn.type === "fund_spend" && byId.get(txn.fundId).group === "wealth")
    throw new HttpError(
      409,
      `${byId.get(txn.fundId).name} is personal wealth, which isn't spent from directly. Take the money out to cash first.`,
    );
  // A starting balance is what the fund held before tracking began, so it
  // only makes sense before anything else was recorded against the fund.
  if (
    txn.type === "opening" &&
    others.some((t) => t.fundId === txn.fundId || t.toFundId === txn.fundId)
  )
    throw new HttpError(
      409,
      `${byId.get(txn.fundId).name} already has history. Record a deposit instead.`,
    );
  // Checks the fund's balance after every recorded transaction, whatever its
  // date, not the balance as of this transaction's date. A backdated
  // withdrawal can pass while the fund was short on that day, as long as a
  // later deposit covers it.
  if (FUND_OUT_TYPES.has(txn.type)) {
    const balance = fundBalances(others).get(txn.fundId) ?? 0;
    if (txn.amountMinor > balance)
      throw new HttpError(409, `${byId.get(txn.fundId).name} only holds ${cedis(balance)}.`);
  }
}

/**
 * Refuses deleting transactions when that would leave a fund they touch below
 * zero (for example the deposit that a later withdrawal relied on). Funds the
 * deleted transactions don't touch are not checked, so one bad balance can't
 * block every unrelated delete.
 */
function checkDeleteAgainstLedger(txnIds, txns) {
  const ids = new Set(Array.isArray(txnIds) ? txnIds : [txnIds]);
  const touched = new Set(
    txns.filter((t) => ids.has(t.id)).flatMap((t) => [t.fundId, t.toFundId].filter(Boolean)),
  );
  const remaining = txns.filter((t) => !ids.has(t.id));
  for (const [fundId, balance] of fundBalances(remaining)) {
    if (touched.has(fundId) && balance < 0)
      throw new HttpError(
        409,
        "Deleting this would leave a fund below zero. Delete the later withdrawal first.",
      );
  }
}

/**
 * Refuses deleting transactions that touch an archived fund. Archiving needs a
 * zero balance, so taking a transaction away would leave the archived fund
 * holding money (or owing it) where no card or projection shows it.
 */
function checkDeleteTouchesNoArchivedFund(deleted, funds) {
  const byId = new Map(funds.map((f) => [f.id, f]));
  for (const fundId of deleted.flatMap((t) => [t.fundId, t.toFundId].filter(Boolean))) {
    const fund = byId.get(fundId);
    if (fund?.archived) throw new HttpError(409, `${fund.name} is archived. Restore it first.`);
  }
}

module.exports = {
  SCOPE,
  FUND_GROUPS,
  TXN_TYPES,
  EXPECTED_STATUSES,
  MAX_MINOR,
  id,
  date,
  minor,
  text,
  openedAt,
  expectsNew,
  parseFund,
  parseBill,
  parseTxn,
  parseBudget,
  parseMoneyPlan,
  parseExpected,
  parseSplits,
  parsePaydayDeposits,
  month,
  parseProfile,
  parseNewFunds,
  parsePlanMonth,
  fundBalances,
  cashBalance,
  checkTxnAgainstLedger,
  checkDeleteAgainstLedger,
  checkDeleteTouchesNoArchivedFund,
};
