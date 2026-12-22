import { describe, it, expect } from "vitest";
import type { Bill, Fund, FundGroup } from "@/types/finance";
import { quickExamples, readQuick, type QuickContext } from "./quickRecord";

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const fund = (id: string, name: string, group: FundGroup): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name,
  group,
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
});
const bill: Bill = {
  ...stamp,
  id: "internet",
  kind: "bill",
  name: "Internet",
  type: "fixed",
  amountMinor: 27000,
  dueDay: 2,
  category: "Internet",
  archived: false,
};

const ctx: QuickContext = {
  funds: [
    fund("em", "Emergency", "emergency"),
    fund("rent", "Rent", "rent"),
    fund("lap", "New laptop", "goal"),
    fund("tb", "Treasury bills", "wealth"),
  ],
  bills: [bill],
  today: "2026-12-14",
  transportCategory: "Transport",
};

const read = (text: string) => readQuick(text, ctx);

describe("readQuick", () => {
  it("reads spending, its category from a word, and keeps the words as the note", () => {
    expect(read("spent 45 trotro")).toEqual({
      txn: {
        type: "expense",
        date: "2026-12-14",
        amountMinor: 4500,
        fundId: "",
        toFundId: "",
        category: "Transport",
        note: "trotro",
      },
      categoryFrom: "trotro",
      missing: null,
    });
    expect(read("45 trotro").txn.type).toBe("expense");
    expect(read("paid 1,250.50 for groceries yesterday").txn).toMatchObject({
      amountMinor: 125050,
      category: "Food & groceries",
      date: "2026-12-13",
    });
  });

  it("files spending on a bill under the bill's category", () => {
    expect(read("paid 270 internet").txn).toMatchObject({ type: "expense", category: "Internet" });
  });

  it("files spending it can't place under Other", () => {
    expect(read("spent 30 on something odd").txn).toMatchObject({
      category: "Other",
      note: "something odd",
    });
  });

  it("reads money in, who it came from, and its category", () => {
    expect(read("got 8000 from Prince").txn).toMatchObject({
      type: "income",
      amountMinor: 800000,
      category: "Other",
      note: "Prince",
    });
    expect(read("received 6500 salary").txn).toMatchObject({ type: "income", category: "Salary" });
  });

  it("reads saving into a fund, by full name or the start of a word", () => {
    expect(read("500 into emergency").txn).toMatchObject({
      type: "deposit",
      fundId: "em",
      amountMinor: 50000,
    });
    expect(read("saved 200 to laptop").txn).toMatchObject({ type: "deposit", fundId: "lap" });
    expect(read("put 100 into treasury bills").txn).toMatchObject({ fundId: "tb" });
  });

  it("reads taking money out of a fund", () => {
    expect(read("took 200 out of laptop").txn).toMatchObject({ type: "withdrawal", fundId: "lap" });
    expect(read("withdrew 50 from emergency").txn).toMatchObject({
      type: "withdrawal",
      fundId: "em",
    });
  });

  it("reads paying straight from a fund, filed under the fund's name", () => {
    expect(read("paid 10800 from rent").txn).toMatchObject({
      type: "fund_spend",
      fundId: "rent",
      category: "Rent",
    });
    expect(read("paid 100 from treasury bills").missing).toMatch(/isn't spent from directly/);
  });

  it("reads moving money between funds", () => {
    expect(read("moved 300 from emergency to rent").txn).toMatchObject({
      type: "transfer",
      fundId: "em",
      toFundId: "rent",
    });
    expect(read("moved 300 from emergency").missing).toMatch(/both funds/);
    // A shorter fund name first still reads in the order typed.
    expect(read("moved 300 from rent to emergency").txn).toMatchObject({
      type: "transfer",
      fundId: "rent",
      toFundId: "em",
    });
  });

  it("reads 'from' as a fund only when a whole word names one", () => {
    const shop = { ...ctx, funds: [...ctx.funds, fund("shop", "Shopping fund", "goal")] };
    expect(readQuick("bought 45 airtime from shop", shop).txn).toMatchObject({
      type: "expense",
      fundId: "",
    });
    expect(read("paid 900 from laptop").txn).toMatchObject({ type: "fund_spend", fundId: "lap" });
    expect(read("paid 50 from my rent").txn).toMatchObject({ type: "fund_spend", fundId: "rent" });
  });

  it("says what is missing", () => {
    expect(read("").missing).toMatch(/Type what happened/);
    expect(read("spent trotro").missing).toMatch(/amount/);
    expect(read("saved 200").missing).toMatch(/Name the fund/);
    expect(read("spent 0 trotro").missing).toMatch(/amount/);
  });

  it("ignores currency words around the amount", () => {
    expect(read("spent GH₵ 45 on trotro").txn.amountMinor).toBe(4500);
    expect(read("spent 45 cedis trotro").txn.amountMinor).toBe(4500);
    expect(read("spent ghc45 trotro").txn.amountMinor).toBe(4500);
    expect(read("spent 45 ghc trotro").txn.note).not.toMatch(/ghc/);
  });
});

describe("quickExamples", () => {
  it("uses her own pots, and every example reads in full", () => {
    const examples = quickExamples(ctx);
    expect(examples).toEqual([
      "spent 45 trotro",
      "spent 120 food",
      "got 8000 from Prince",
      "500 into emergency",
      "moved 300 from emergency to rent",
      "took 200 out of emergency",
    ]);
    for (const x of examples) expect(readQuick(x, ctx).missing).toBeNull();
  });

  it("offers only the spending and income lines without pots", () => {
    expect(quickExamples({ ...ctx, funds: [] })).toEqual([
      "spent 45 trotro",
      "spent 120 food",
      "got 8000 from Prince",
    ]);
  });

  it("reads her real pot names, and drops a line two same-named pots would break", () => {
    const funds = [
      fund("rent", "Rent", "rent"),
      fund("em", "Emergency fund", "emergency"),
      fund("lt", "Long-term pot", "wealth"),
      fund("st", "Short-term pot", "wealth"),
    ];
    const real = quickExamples({ ...ctx, funds });
    expect(real).toContain("moved 300 from rent to emergency fund");
    for (const x of real) expect(readQuick(x, { ...ctx, funds }).missing).toBeNull();

    const twins = [fund("a", "Savings", "goal"), fund("b", "Savings", "goal")];
    const offered = quickExamples({ ...ctx, funds: twins });
    expect(offered.some((x) => x.startsWith("moved"))).toBe(false);
    for (const x of offered) expect(readQuick(x, { ...ctx, funds: twins }).missing).toBeNull();
  });
});
