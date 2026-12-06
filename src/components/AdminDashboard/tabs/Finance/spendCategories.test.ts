import { describe, it, expect } from "vitest";
import type { Budget, Profile } from "@/types/finance";
import { spendCategoriesFor } from "./TransactionsView";

const stamp = { scope: "me" as const, createdAt: "", updatedAt: "" };
const budget: Budget = {
  ...stamp,
  id: "b",
  kind: "budget",
  month: "2026-11",
  netIncomeMinor: 0,
  lines: [
    { id: "1", label: "Food", amountMinor: 1, fundId: "" },
    { id: "2", label: "Rent", amountMinor: 1, fundId: "rent" },
  ],
};

describe("spendCategoriesFor", () => {
  it("offers the plan's transport category even without a budget line for it", () => {
    const profile = { transportCategory: "Transport" } as Profile;
    expect(spendCategoriesFor([budget], profile, "2026-12")).toEqual([
      "Food",
      "Transport",
      "Other",
    ]);
    expect(spendCategoriesFor([], null, "2026-12")).toEqual(["Other"]);
  });

  it("keeps Other first, as the default, when there is no budget", () => {
    const profile = { transportCategory: "Transport" } as Profile;
    expect(spendCategoriesFor([], profile, "2026-12")).toEqual(["Other", "Transport"]);
  });
});
