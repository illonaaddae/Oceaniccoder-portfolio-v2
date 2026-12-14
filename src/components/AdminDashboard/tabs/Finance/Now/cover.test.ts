import { describe, expect, it } from "vitest";
import type { FlowLine } from "./flowLines";
import type { ExpectedIncome } from "@/types/finance";
import { coverChoices, coverPayday, monthsLeft, type CoverSource } from "./cover";

const line = (key: string, needMinor: number, kind: FlowLine["kind"] = "spend"): FlowLine => ({
  key,
  label: key,
  amountMinor: needMinor,
  needMinor,
  sub: "",
  kind,
});
const src = (
  key: string,
  amountMinor: number,
  kind: CoverSource["kind"] = "client",
): CoverSource => ({
  key,
  label: key,
  sub: "",
  amountMinor,
  kind,
});
const salary = (amountMinor: number) => src("salary", amountMinor, "salary");

// Like hers: rent 5,400 and bills 420 are never cut, so a 3,700 salary
// leaves rent part-covered and everything after it uncovered.
const SHORT = [
  line("rent", 540_000, "pot"),
  line("bills", 42_000),
  line("transport", 69_000),
  line("upkeep", 150_000),
];

describe("coverPayday", () => {
  it("fills the lines in order from the salary and says what is left uncovered", () => {
    const c = coverPayday(SHORT, [salary(370_000)]);
    expect(c.lines.map((l) => [l.key, l.parts, l.uncoveredMinor])).toEqual([
      ["rent", [{ sourceKey: "salary", amountMinor: 370_000 }], 170_000],
      ["bills", [], 42_000],
      ["transport", [], 69_000],
      ["upkeep", [], 150_000],
    ]);
    expect(c.needMinor).toBe(801_000);
    expect(c.shortMinor).toBe(431_000);
    expect(c.spareMinor).toBe(0);
  });

  it("covers the rest from a counted client payment and puts what is over into pots", () => {
    const c = coverPayday(SHORT, [salary(370_000), src("e1", 800_000)]);
    expect(c.shortMinor).toBe(0);
    expect(c.lines[0].parts).toEqual([
      { sourceKey: "salary", amountMinor: 370_000 },
      { sourceKey: "e1", amountMinor: 170_000 },
    ]);
    expect(c.lines.every((l) => l.uncoveredMinor === 0)).toBe(true);
    const spare = c.lines[c.lines.length - 1];
    expect(spare).toMatchObject({ key: "spare", label: "Into pots", kind: "pot" });
    expect(spare.needMinor).toBe(369_000);
    expect(spare.parts).toEqual([{ sourceKey: "e1", amountMinor: 369_000 }]);
    expect(c.spareMinor).toBe(369_000);
  });

  it("takes only what it needs from emergency", () => {
    const c = coverPayday(SHORT, [salary(370_000), src("emergency", 1_150_000, "emergency")]);
    expect(c.shortMinor).toBe(0);
    expect(c.spareMinor).toBe(0);
    expect(c.sourceUse.get("emergency")).toBe(431_000);
    expect(c.lines.map((l) => l.key)).not.toContain("spare");
  });

  it("matches the plan when the salary covers it", () => {
    const lines = [line("bills", 42_000), line("upkeep", 150_000), line("invest", 458_000, "pot")];
    const c = coverPayday(lines, [salary(650_000)]);
    expect(c.shortMinor).toBe(0);
    expect(c.spareMinor).toBe(0);
    expect(c.needMinor).toBe(192_000);
    expect(c.lines.map((l) => l.parts)).toEqual([
      [{ sourceKey: "salary", amountMinor: 42_000 }],
      [{ sourceKey: "salary", amountMinor: 150_000 }],
      [{ sourceKey: "salary", amountMinor: 458_000 }],
    ]);
  });

  it("skips lines that need nothing", () => {
    const c = coverPayday([line("bills", 0), line("upkeep", 10_000)], [salary(10_000)]);
    expect(c.lines.map((l) => l.key)).toEqual(["upkeep"]);
  });
});

describe("coverChoices", () => {
  const exp = (id: string, fields: Partial<ExpectedIncome> = {}): ExpectedIncome =>
    ({
      id,
      kind: "expected",
      source: `Client ${id}`,
      amountMinor: 100_000,
      expectedDate: "2027-01-10",
      note: "",
      depositFundId: "",
      status: "expected",
      receivedTxnIds: [],
      ...fields,
    }) as ExpectedIncome;
  const base = {
    rentFundId: "rent",
    nextPayday: "2027-01-25",
    emergency: { balanceMinor: 0, monthlyCostsMinor: 600_000 },
  };

  it("offers client payments due by the next payday, late ones too, not rent's or cancelled", () => {
    const got = coverChoices({
      ...base,
      expected: [
        exp("a"),
        exp("late", { expectedDate: "2026-11-01" }),
        exp("after", { expectedDate: "2027-01-26" }),
        exp("rent", { depositFundId: "rent" }),
        exp("got", { status: "received" }),
        exp("off", { status: "cancelled" }),
        exp("usd", { amountMinor: 0, currency: "USD" }),
      ],
    });
    expect(got.map((s) => [s.key, s.kind, s.amountMinor])).toEqual([
      ["late", "client", 100_000],
      ["a", "client", 100_000],
    ]);
  });

  it("counts a stage paid on the site by its paid date, never an undated payment", () => {
    const got = coverChoices({
      ...base,
      expected: [
        exp("undated", { expectedDate: "" }),
        exp("site", { expectedDate: "", sitePaidOn: "2027-01-05" }),
        exp("a"),
      ],
    });
    expect(got.map((s) => [s.key, s.dueOn, s.sub])).toEqual([
      ["site", "2027-01-05", "Paid on the site"],
      ["a", "2027-01-10", ""],
    ]);
  });

  it("values a USD payment with no cedi amount at the latest rate, as Coming up does", () => {
    const usd = exp("usd", { amountMinor: 0, currency: "USD", foreignMinor: 10_000 });
    expect(coverChoices({ ...base, expected: [usd] })).toEqual([]);
    const got = coverChoices({
      ...base,
      expected: [usd],
      rates: [
        { id: "r0", day: "2027-01-01", usd: 14, gbp: 18, eur: 15, source: "BoG", fetchedAt: "" },
        { id: "r1", day: "2027-01-02", usd: 15, gbp: 19, eur: 16, source: "BoG", fetchedAt: "" },
      ],
    });
    expect(got.map((s) => [s.key, s.amountMinor])).toEqual([["usd", 150_000]]);
  });

  it("offers emergency savings last, only when there are some", () => {
    expect(coverChoices({ ...base, expected: [] })).toEqual([]);
    const got = coverChoices({
      ...base,
      expected: [exp("a")],
      emergency: { balanceMinor: 900_000, monthlyCostsMinor: 600_000 },
    });
    expect(got.map((s) => s.key)).toEqual(["a", "emergency"]);
    expect(got[1]).toMatchObject({ kind: "emergency", amountMinor: 900_000 });
  });
});

describe("monthsLeft", () => {
  it("says how many months of costs the emergency savings keep after a use, rounded down", () => {
    expect(monthsLeft({ balanceMinor: 900_000, monthlyCostsMinor: 600_000 }, 0)).toBe(1.5);
    expect(monthsLeft({ balanceMinor: 900_000, monthlyCostsMinor: 600_000 }, 431_000)).toBe(0.7);
    expect(monthsLeft({ balanceMinor: 900_000, monthlyCostsMinor: 0 }, 0)).toBe(0);
  });
});
