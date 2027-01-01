import { describe, it, expect } from "vitest";
import type { Fund, FundGroup } from "@/types/finance";
import type { PaydayPlan, PlanLine } from "@/utils/finance/plan";
import { flowLines } from "./flowLines";

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const fund = (id: string, group: FundGroup): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name: id,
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

const line = (key: PlanLine["key"], amountMinor: number, fields: Partial<PlanLine> = {}) => ({
  key,
  label: key,
  amountMinor,
  suggestedMinor: amountMinor,
  overridden: false,
  reducedFromMinor: null,
  fundId: "",
  ...fields,
});

const plan = (lines: PlanLine[]): PaydayPlan => ({
  salaryMinor: 100000,
  lines,
  shortfallMinor: 0,
  rent: null,
  emergency: { targetMinor: 0, balanceMinor: 0, monthlyCostsMinor: 0, monthsCovered: 0 },
  rentLineShortMinor: 0,
  basedOnMonths: 3,
});

describe("flowLines on a monthly money plan", () => {
  const funds = [fund("skin", "goal"), fund("short", "wealth"), fund("long", "wealth")];

  it("draws every pot's money: unfunded goals as cash, investing pot by pot", () => {
    const out = flowLines(
      plan([
        line("setAside", 50000, {
          label: "Set aside",
          parts: [
            { fundId: "skin", label: "Personal care", amountMinor: 30000, wantedMinor: 30000 },
          ],
          pots: [
            { potId: "personal-care", name: "Personal care", amountMinor: 30000, fundId: "skin" },
            { potId: "gas", name: "Gas", amountMinor: 20000, fundId: "" },
          ],
        }),
        line("shortTerm", 50000, {
          label: "Investing",
          pots: [
            { potId: "tbills", name: "T-bills", amountMinor: 30000, fundId: "short" },
            { potId: "shares", name: "Shares", amountMinor: 20000, fundId: "long" },
          ],
        }),
        line("longTerm", 0, { fundId: "long" }),
      ]),
      funds,
      [],
      [],
      3,
    );
    expect(out.map((l) => [l.key, l.amountMinor, l.kind])).toEqual([
      ["goal-skin", 30000, "pot"],
      ["setAside-cash", 20000, "spend"],
      ["invest", 50000, "pot"],
    ]);
  });
});
