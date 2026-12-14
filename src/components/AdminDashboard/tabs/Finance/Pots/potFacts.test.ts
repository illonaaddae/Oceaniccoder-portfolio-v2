import { describe, expect, it } from "vitest";
import type { Fund } from "@/types/finance";
import { moveAmounts, potFacts, shelfOf } from "./potFacts";

const fund = (id: string, group: Fund["group"], fields: Partial<Fund> = {}): Fund => ({
  scope: "me",
  createdAt: "2026-11-01",
  updatedAt: "2026-11-01",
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
  ...fields,
});

describe("shelfOf", () => {
  it("puts rent and emergency on Must-haves, wealth on Wealth, goals on Goals", () => {
    expect(["rent", "emergency", "wealth", "goal"].map((g) => shelfOf(g as Fund["group"]))).toEqual(
      ["must", "must", "wealth", "goal"],
    );
  });
});

describe("potFacts", () => {
  const today = "2026-12-14";

  it("fills a goal toward its target, with what the payday puts in", () => {
    const f = potFacts(fund("laptop", "goal", { targetMinor: 600000 }), {
      balanceMinor: 190000,
      perPaydayMinor: 60000,
      emergencyTargetMinor: 0,
      biggestWealthMinor: 0,
      today,
    });
    expect(f).toMatchObject({ goalMinor: 600000, fill: 190000 / 600000, perPaydayMinor: 60000 });
  });

  it("fills emergency toward the plan's months of costs", () => {
    const f = potFacts(fund("em", "emergency"), {
      balanceMinor: 1150000,
      perPaydayMinor: 0,
      emergencyTargetMinor: 1000000,
      biggestWealthMinor: 0,
      today,
    });
    expect(f.goalMinor).toBe(1000000);
    expect(f.fill).toBe(1);
  });

  it("draws wealth without a target against the biggest wealth pot", () => {
    const f = potFacts(fund("short", "wealth"), {
      balanceMinor: 420000,
      perPaydayMinor: 30000,
      emergencyTargetMinor: 0,
      biggestWealthMinor: 820000,
      today,
    });
    expect(f.goalMinor).toBe(0);
    expect(f.fill).toBeCloseTo(420000 / 820000);
  });

  it("never fills past full or below empty", () => {
    const over = potFacts(fund("g", "goal", { targetMinor: 1000 }), {
      balanceMinor: 5000,
      perPaydayMinor: 0,
      emergencyTargetMinor: 0,
      biggestWealthMinor: 0,
      today,
    });
    const none = potFacts(fund("g", "goal"), {
      balanceMinor: -50,
      perPaydayMinor: 0,
      emergencyTargetMinor: 0,
      biggestWealthMinor: 0,
      today,
    });
    expect([over.fill, none.fill]).toEqual([1, 0]);
  });
});

describe("moveAmounts", () => {
  it("offers the plan's amount, two round ones and what fills the pot when adding", () => {
    expect(
      moveAmounts("add", { balanceMinor: 190000, goalMinor: 600000, perPaydayMinor: 60000 }),
    ).toEqual([
      { label: "GH₵ 600 · plan", minor: 60000 },
      { label: "GH₵ 100", minor: 10000 },
      { label: "GH₵ 500", minor: 50000 },
      { label: "Fill it · GH₵ 4,100", minor: 410000 },
    ]);
  });

  it("leaves out a plan of nothing and a pot already full", () => {
    expect(
      moveAmounts("add", { balanceMinor: 700000, goalMinor: 600000, perPaydayMinor: 0 }).map(
        (a) => a.label,
      ),
    ).toEqual(["GH₵ 100", "GH₵ 500"]);
  });

  it("offers everything in the pot when taking out or moving, and nothing over it", () => {
    expect(moveAmounts("take", { balanceMinor: 30000, goalMinor: 0, perPaydayMinor: 0 })).toEqual([
      { label: "GH₵ 100", minor: 10000 },
      { label: "All · GH₵ 300", minor: 30000 },
    ]);
    expect(moveAmounts("move", { balanceMinor: 0, goalMinor: 0, perPaydayMinor: 0 })).toEqual([]);
  });
});
