import { describe, expect, it } from "vitest";
import type { Institution } from "@/types/finance";
import { KIND_NAMES, OTHER_PLACE, QUICK_PICKS, heldAtGroups } from "./fundSuggestions";

const inst = (id: string, name: string, fields: Partial<Institution> = {}): Institution => ({
  id,
  name,
  regulator: "BoG",
  kinds: ["fixed_deposit"],
  url: `https://${id}.example/`,
  listUrl: "https://www.bog.gov.gh/list",
  checkedOn: "2026-12-08",
  ...fields,
});

const bankA = inst("bog-a", "Bank A");
const bankB = inst("bog-b", "Bank B");
const bankC = inst("bog-c", "Bank C");
const fund = inst("sec-f", "Fund Co", { regulator: "SEC", kinds: ["unit_trust"] });
const mine = inst("own-susu", "My susu group", { own: true });

describe("New fund suggestions", () => {
  it("names each kind", () => {
    expect(KIND_NAMES.wealth).toBe("Personal wealth");
    expect(KIND_NAMES.emergency).toBe("Emergency fund");
    expect(KIND_NAMES.rent).toBe("Rent");
    expect(KIND_NAMES.goal).toBe("");
  });

  it("gives Car and House their costs and rates, and the rest a name only", () => {
    expect(QUICK_PICKS.map((p) => p.label)).toEqual(["Laptop", "Phone", "Travel", "Car", "House"]);
    const pick = (key: string) => QUICK_PICKS.find((p) => p.key === key)!;
    expect(pick("car")).toMatchObject({ name: "Car", inflationPct: 14.4 });
    expect(pick("car").items).toHaveLength(6);
    expect(pick("house")).toMatchObject({ name: "House", inflationPct: 9.7 });
    expect(pick("house").items).toHaveLength(10);
    for (const key of ["laptop", "phone", "travel"]) {
      expect(pick(key).items).toBeUndefined();
      expect(pick(key).inflationPct).toBeUndefined();
    }
  });

  it("puts her banks first and only once", () => {
    const groups = heldAtGroups([bankB, bankA], [bankA, bankB, bankC, fund, mine]);
    expect(groups[0]).toEqual({
      group: "Your banks",
      options: [
        { value: "Bank B", label: "Bank B" },
        { value: "Bank A", label: "Bank A" },
      ],
    });
    const later = groups.slice(1).flatMap((g) => g.options.map((o) => o.value));
    expect(later).not.toContain("Bank A");
    expect(later).not.toContain("Bank B");
    expect(later).toContain("Bank C");
    expect(later).toContain("Fund Co");
    expect(groups.find((g) => g.group === "Added by you")?.options).toEqual([
      { value: "My susu group", label: "My susu group" },
    ]);
    expect(groups[groups.length - 1]).toEqual({
      group: "Other",
      options: [{ value: OTHER_PLACE, label: "Somewhere else" }],
    });
  });

  it("leaves out Your banks when she has none", () => {
    const groups = heldAtGroups([], [bankA, fund]);
    expect(groups.map((g) => g.group)).not.toContain("Your banks");
    expect(groups[0].options[0].value).toBe("Bank A");
  });

  it("lists a name once even when two entries share it", () => {
    const twin = inst("own-twin", "Bank C", { own: true });
    const values = heldAtGroups([], [bankC, twin]).flatMap((g) => g.options.map((o) => o.value));
    expect(values.filter((v) => v === "Bank C")).toHaveLength(1);
  });
});
