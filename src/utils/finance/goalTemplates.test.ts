import { describe, it, expect } from "vitest";
import { GOAL_TEMPLATES, templateItems } from "./goalTemplates";

describe("GOAL_TEMPLATES", () => {
  it("offers a house and a car, in that order", () => {
    expect(GOAL_TEMPLATES.map((t) => t.key)).toEqual(["house", "car"]);
  });

  it.each(GOAL_TEMPLATES)("$key fits what the fund form and the API accept", (t) => {
    expect(t.name.length).toBeGreaterThan(0);
    expect(t.name.length).toBeLessThanOrEqual(60);
    expect(t.notes.length).toBeLessThanOrEqual(500);
    expect(t.items.length).toBeGreaterThan(0);
    expect(t.items.length).toBeLessThanOrEqual(30);
    for (const item of t.items) expect(item.length).toBeLessThanOrEqual(60);
    expect(new Set(t.items).size).toBe(t.items.length);
    expect(t.inflationPct).toBeGreaterThan(0);
    expect(t.inflationPct).toBeLessThanOrEqual(30);
    expect(String(t.inflationPct)).toMatch(/^\d{1,2}(\.\d)?$/);
  });

  it("starts the house with land and its papers before any building", () => {
    const house = GOAL_TEMPLATES.find((t) => t.key === "house")!;
    expect(house.items.slice(0, 5)).toEqual([
      "Land",
      "Site plan and survey",
      "Search, indenture and stamp duty",
      "Land title registration",
      "Building permit",
    ]);
    expect(house.inflationPct).toBe(9.7);
  });

  it("counts the car's costs beyond its price, at transport inflation", () => {
    const car = GOAL_TEMPLATES.find((t) => t.key === "car")!;
    expect(car.items[0]).toBe("Car price");
    expect(car.items).toContain("DVLA registration and number plates");
    expect(car.items).toContain("First year's insurance");
    expect(car.inflationPct).toBe(14.4);
  });

  it("says where each inflation rate comes from", () => {
    for (const t of GOAL_TEMPLATES) expect(t.notes).toMatch(/November 2026 \(GSS\)/);
  });
});

describe("templateItems", () => {
  it("makes one empty item per cost, each with its own id", () => {
    const items = templateItems(["Land", "Roofing"]);
    expect(items.map((i) => i.name)).toEqual(["Land", "Roofing"]);
    for (const i of items) {
      expect(i).toMatchObject({ budgetMinor: 0, ceilingMinor: 0, boughtMinor: null, boughtOn: "" });
      expect(i.id).toMatch(/^[a-z0-9]+$/i);
    }
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
  });
});
