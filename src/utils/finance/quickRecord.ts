// The quick record box on Finance's Now: a line she types, such as
// "spent 45 trotro", "got 8000 from Prince", "500 into emergency", "took 200
// out of laptop", "moved 300 from emergency to rent" or "paid 900 from rent",
// read into one transaction. Pure: the box shows what it understood and
// records it through addTxn like the full form.
import type { Bill, Fund, TxnInput, TxnType } from "@/types/finance";

export interface QuickContext {
  /** Active funds only. */
  funds: Fund[];
  bills: Bill[];
  /** "YYYY-MM-DD" in local time. */
  today: string;
  /** The plan's transport category, or "Transport". */
  transportCategory: string;
}

export interface QuickRecord {
  txn: TxnInput;
  /** The word the category was read from ("trotro"), or "" when it wasn't. */
  categoryFrom: string;
  /** Why it can't be recorded yet; null when it can. */
  missing: string | null;
}

/** Words that pick a spending category, checked after bill names. */
const SPEND_WORDS: [string, string[]][] = [
  [
    "@transport",
    [
      "trotro",
      "uber",
      "bolt",
      "yango",
      "taxi",
      "cab",
      "fuel",
      "petrol",
      "diesel",
      "bus",
      "okada",
      "fare",
      "transport",
      "ride",
    ],
  ],
  [
    "Eating out",
    ["lunch", "dinner", "breakfast", "restaurant", "kfc", "pizza", "takeaway", "eating"],
  ],
  [
    "Food & groceries",
    [
      "food",
      "groceries",
      "grocery",
      "market",
      "chop",
      "waakye",
      "kenkey",
      "banku",
      "rice",
      "bread",
      "fruit",
      "provisions",
    ],
  ],
  ["Airtime & data", ["airtime", "data", "bundle", "credit"]],
  ["Utilities", ["ecg", "electricity", "light", "water", "gas", "prepaid"]],
  ["Health", ["hospital", "pharmacy", "drugs", "medicine", "clinic", "doctor"]],
  ["Personal care", ["salon", "hair", "barber", "nails", "skincare"]],
  ["Clothing", ["clothes", "dress", "shoes", "shirt", "fabric"]],
  ["Household", ["soap", "detergent", "household", "cleaning", "toiletries"]],
  ["Family support", ["mum", "mom", "mother", "dad", "father", "family", "sister", "brother"]],
  ["Giving", ["church", "tithe", "offering", "donation"]],
  ["Subscriptions", ["netflix", "spotify", "subscription", "icloud", "youtube", "prime"]],
  ["Education", ["course", "books", "book", "school", "fees", "class"]],
  ["Entertainment", ["movie", "cinema", "concert", "game", "games", "outing"]],
];

const INCOME_WORDS: [string, string[]][] = [
  ["Salary", ["salary", "pay", "wages"]],
  ["Freelance", ["client", "freelance", "project", "invoice"]],
  ["Bonus", ["bonus"]],
  ["Gift", ["gift"]],
  ["Family", ["mum", "mom", "dad", "family"]],
  ["Allowance", ["allowance"]],
];

const VERBS: Record<string, TxnType | "spend-like" | "move"> = {
  spent: "spend-like",
  spend: "spend-like",
  paid: "spend-like",
  pay: "spend-like",
  bought: "spend-like",
  buy: "spend-like",
  got: "income",
  get: "income",
  received: "income",
  receive: "income",
  earned: "income",
  income: "income",
  saved: "deposit",
  save: "deposit",
  put: "deposit",
  deposit: "deposit",
  deposited: "deposit",
  took: "withdrawal",
  take: "withdrawal",
  withdrew: "withdrawal",
  withdraw: "withdrawal",
  moved: "move",
  move: "move",
  transfer: "move",
  transferred: "move",
};

const FILLER = new Set(["on", "for", "at", "the", "a", "an", "of", "my", "some", "and", "in"]);

/** "1,250.50" → 125050; null for anything that isn't an amount. */
function amountOf(text: string): number | null {
  const n = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) return null;
  return Math.round(n * 100);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const lower = (s: string) => s.trim().toLowerCase();

/**
 * The fund a phrase starts with: the longest fund name it begins with, else
 * a fund with a word its first word matches (3 letters or more). `whole`
 * wants that word whole, not just its start, so "from shop" isn't read as
 * a Shopping fund.
 */
function fundIn(
  words: string[],
  funds: Fund[],
  { whole = false }: { whole?: boolean } = {},
): { fund: Fund; used: number } | null {
  const phrase = ` ${words.join(" ")} `;
  const byName = [...funds]
    .sort((a, b) => b.name.length - a.name.length)
    .find((f) => lower(f.name) && phrase.startsWith(` ${lower(f.name)} `));
  if (byName) return { fund: byName, used: lower(byName.name).split(/\s+/).length };
  const w = words[0];
  if (!w || w.length < 3) return null;
  const f = funds.find((x) =>
    lower(x.name)
      .split(/\s+/)
      .some((part) => (whole ? part === w : part.startsWith(w))),
  );
  return f ? { fund: f, used: 1 } : null;
}

/** The words after a fund phrase's lead word, without filler like "my" or "the". */
const phraseAfter = (words: string[], start: number) =>
  words.slice(start).filter((x) => !FILLER.has(x) || x === "of");

/** Reads one typed line into a transaction, or says what it still needs. */
export function readQuick(input: string, ctx: QuickContext): QuickRecord {
  let words = input
    .toLowerCase()
    .replace(/(?<=^|[\s\d])(?:gh[s₵¢c]|₵|cedis?)(?=[\s\d]|$)/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let date = ctx.today;
  words = words.filter((w) => {
    if (w === "yesterday") date = addDays(ctx.today, -1);
    return w !== "yesterday" && w !== "today";
  });

  let amountMinor: number | null = null;
  words = words.filter((w) => {
    if (amountMinor === null && /^\d[\d,]*(\.\d{1,2})?$/.test(w)) {
      amountMinor = amountOf(w);
      return false;
    }
    return true;
  });

  let verb: TxnType | "spend-like" | "move" | null = null;
  words = words.filter((w) => {
    if (verb === null && VERBS[w]) {
      verb = VERBS[w];
      return false;
    }
    return true;
  });

  // Fund phrases: "into X", "to X", "out of X", "from X".
  let intoFund: Fund | null = null;
  let fromFund: Fund | null = null;
  const rest: string[] = [];
  let fromName = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const after = phraseAfter(words, i + 1);
    if (w === "into" || (w === "to" && (verb === "move" || verb === "deposit"))) {
      const hit = fundIn(after, ctx.funds);
      if (hit) {
        intoFund = hit.fund;
        i += countUsed(words, i + 1, hit.used);
        continue;
      }
    }
    if (w === "out" && words[i + 1] === "of") {
      const hit = fundIn(phraseAfter(words, i + 2), ctx.funds);
      if (hit) {
        fromFund = hit.fund;
        i += 1 + countUsed(words, i + 2, hit.used);
        continue;
      }
    }
    if (w === "from") {
      const hit =
        verb === "income" ? null : fundIn(phraseAfter(words, i + 1), ctx.funds, { whole: true });
      if (hit) {
        fromFund = hit.fund;
        i += countUsed(words, i + 1, hit.used);
        continue;
      }
      if (verb === "income") {
        fromName = words.slice(i + 1).join(" ");
        break;
      }
    }
    rest.push(w);
  }

  let type: TxnType;
  if (verb === "income") type = "income";
  else if (verb === "move" || (fromFund && intoFund)) type = "transfer";
  else if (verb === "withdrawal") type = "withdrawal";
  else if (verb === "deposit" || (intoFund && !fromFund)) type = "deposit";
  else if (verb === "spend-like" && fromFund) type = "fund_spend";
  else if (!verb && fromFund) type = "withdrawal";
  else type = "expense";
  // "took 200 out of laptop": a withdrawal names the fund it leaves.
  if (type === "withdrawal" && !fromFund && intoFund) {
    fromFund = intoFund;
    intoFund = null;
  }

  const described = rest.filter((w) => !FILLER.has(w));
  let category = "";
  let categoryFrom = "";
  if (type === "expense") {
    const bill = ctx.bills.find(
      (b) => lower(b.name) && ` ${described.join(" ")} `.includes(` ${lower(b.name)} `),
    );
    if (bill) {
      category = bill.category;
      categoryFrom = lower(bill.name);
    } else {
      for (const [name, keys] of SPEND_WORDS) {
        const hit = described.find((w) => keys.includes(w));
        if (hit) {
          category = name === "@transport" ? ctx.transportCategory || "Transport" : name;
          categoryFrom = hit;
          break;
        }
      }
    }
    if (!category) category = "Other";
  } else if (type === "income") {
    const words = [...described, ...fromName.split(/\s+/)];
    for (const [name, keys] of INCOME_WORDS) {
      const hit = words.find((w) => keys.includes(w));
      if (hit) {
        category = name;
        categoryFrom = hit;
        break;
      }
    }
    if (!category) category = "Other";
  } else if (type === "fund_spend") {
    category = fromFund?.name ?? "";
  }

  const capital = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const note =
    type === "income" && fromName ? capital(fromName.trim()) : described.join(" ").slice(0, 200);

  const txn: TxnInput = {
    type,
    date,
    amountMinor: amountMinor ?? 0,
    fundId:
      type === "deposit"
        ? (intoFund?.id ?? "")
        : type === "withdrawal" || type === "fund_spend" || type === "transfer"
          ? (fromFund?.id ?? "")
          : "",
    toFundId: type === "transfer" ? (intoFund?.id ?? "") : "",
    category,
    note,
  };

  let missing: string | null = null;
  if (!input.trim()) missing = "Type what happened, like: spent 45 trotro.";
  else if (amountMinor === null) missing = "Add an amount, like 45 or 1,200.50.";
  else if (type === "transfer" && (!txn.fundId || !txn.toFundId))
    missing = "Name both funds, like: moved 300 from emergency to rent.";
  else if (type === "transfer" && txn.fundId === txn.toFundId)
    missing = "Name two different funds.";
  else if ((type === "deposit" || type === "withdrawal" || type === "fund_spend") && !txn.fundId)
    missing = "Name the fund, like: 500 into emergency.";
  else if (type === "fund_spend" && fromFund?.group === "wealth")
    missing = `${fromFund.name} is wealth, which isn't spent from directly. Take it out to cash first.`;
  return { txn, categoryFrom, missing };
}

/** How many words a fund match took, skipping filler words in between. */
function countUsed(words: string[], start: number, used: number): number {
  let taken = 0;
  let i = start;
  while (i < words.length && taken < used) {
    if (!FILLER.has(words[i]) || words[i] === "of") taken++;
    i++;
  }
  return i - start;
}

/**
 * Lines to start from, in her own words and with her own pots, so the box
 * shows what it understands instead of leaving her to guess. Only lines the
 * box reads in full are offered, so an odd pot name never makes a broken one.
 */
export function quickExamples(ctx: QuickContext): string[] {
  const pots = [...new Set(ctx.funds.map((f) => f.name.trim().toLowerCase()).filter(Boolean))];
  const candidates = ["spent 45 trotro", "spent 120 food", "got 8000 from Prince"];
  if (pots[0]) candidates.push(`500 into ${pots[0]}`);
  if (pots[1]) candidates.push(`moved 300 from ${pots[0]} to ${pots[1]}`);
  if (pots[0]) candidates.push(`took 200 out of ${pots[0]}`);
  return candidates.filter((x) => readQuick(x, ctx).missing === null);
}
