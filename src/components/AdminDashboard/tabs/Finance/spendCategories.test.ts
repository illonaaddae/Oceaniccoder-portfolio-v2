import { describe, it, expect } from "vitest";
import type { Budget, Profile, Txn } from "@/types/finance";
import {
  SPEND_CATEGORIES,
  defaultSpendCategory,
  incomeCategoriesFor,
  spendCategoriesFor,
} from "./TransactionsView";

const stamp = { scope: "me" as const, createdAt: "", updatedAt: "" };
const budget: Budget = {
  ...stamp,
  id: "b",
  kind: "budget",
  month: "2026-11",
  netIncomeMinor: 0,
  lines: [
    { id: "1", label: "Market", amountMinor: 1, fundId: "" },
    { id: "2", label: "Rent", amountMinor: 1, fundId: "rent" },
  ],
};
const txn = (type: Txn["type"], category: string): Txn => ({
  ...stamp,
  id: category,
  kind: "txn",
  type,
  date: "2026-11-02",
  amountMinor: 100,
  fundId: "",
  toFundId: "",
  category,
  note: "",
});

describe("spending categories", () => {
  it("offers a full list with no budget, Other last and the default", () => {
    const list = spendCategoriesFor([], null, "2026-12", []);
    expect(list).toEqual([...SPEND_CATEGORIES.filter((c) => c !== "Other"), "Other"]);
    expect(list).toContain("Transport");
    expect(list).toContain("Food & groceries");
    expect(defaultSpendCategory([], "2026-12")).toBe("Other");
  });

  it("puts the budget's spending lines first, and defaults to the first", () => {
    const list = spendCategoriesFor([budget], null, "2026-12", []);
    expect(list[0]).toBe("Market");
    expect(list).not.toContain("Rent");
    expect(defaultSpendCategory([budget], "2026-12")).toBe("Market");
  });

  it("defaults to the offered Other when the budget's first line is other in any case", () => {
    const lower = {
      ...budget,
      lines: [{ id: "o", label: " other ", amountMinor: 100, fundId: "" }],
    };
    const list = spendCategoriesFor([lower], null, "2026-12", []);
    const chosen = defaultSpendCategory([lower], "2026-12");
    expect(chosen).toBe("Other");
    expect(list).toContain(chosen);
  });

  it("adds the plan's transport category and categories typed before, once each", () => {
    const profile = { transportCategory: "Trotro" } as Profile;
    const list = spendCategoriesFor([], profile, "2026-12", [
      txn("expense", "Hair"),
      txn("expense", "food & groceries"),
      txn("income", "Consulting"),
    ]);
    expect(list).toContain("Trotro");
    expect(list).toContain("Hair");
    expect(list).not.toContain("Consulting");
    expect(list.filter((c) => c.toLowerCase() === "food & groceries")).toHaveLength(1);
    expect(list[list.length - 1]).toBe("Other");
  });
});

describe("income categories", () => {
  it("adds income categories typed before, with Other last", () => {
    const list = incomeCategoriesFor([txn("income", "Consulting"), txn("expense", "Hair")]);
    expect(list[0]).toBe("Salary");
    expect(list).toContain("Consulting");
    expect(list).not.toContain("Hair");
    expect(list[list.length - 1]).toBe("Other");
  });
});
