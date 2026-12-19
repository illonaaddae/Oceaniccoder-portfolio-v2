import { describe, it, expect } from "vitest";
import { BUDGET_RANGES } from "./options";

// The budget step of the brief (Illona, 2026-12-19): no web build costs under
// GHS 5,000, so the list starts there. Dollar hints use about GHS 15 to $1.
describe("BUDGET_RANGES", () => {
  it("starts at GHS 5,000 and keeps Not sure yet last", () => {
    expect(BUDGET_RANGES).toEqual([
      "GHS 5,000 - 10,000 (~$330 - $670)",
      "GHS 10,000 - 20,000 (~$670 - $1,300)",
      "GHS 20,000 - 40,000 (~$1,300 - $2,700)",
      "GHS 40,000 - 80,000 (~$2,700 - $5,300)",
      "GHS 80,000+ (~$5,300+)",
      "Not sure yet",
    ]);
  });

  it("offers nothing below GHS 5,000", () => {
    const floors = BUDGET_RANGES.filter((b) => b.startsWith("GHS")).map((b) =>
      Number(
        b
          .slice(4)
          .match(/^[\d,]+/)?.[0]
          .replace(/,/g, ""),
      ),
    );
    expect(Math.min(...floors)).toBe(5000);
    expect(BUDGET_RANGES.some((b) => /under/i.test(b))).toBe(false);
  });
});
