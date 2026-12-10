// Starting points for the New fund form. Costs only, never amounts: the
// owner fills those in. Rates and stages come from
// docs/superpowers/specs/2026-12-09-finance-research.md; update both together.
import type { FundItem } from "@/types/finance";

export interface GoalTemplate {
  key: "house" | "car";
  label: string;
  name: string;
  inflationPct: number;
  notes: string;
  items: string[];
}

export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    key: "house",
    label: "House",
    name: "House",
    inflationPct: 9.7,
    notes:
      "Land first, then building in stages, as most homes in Ghana are built. 9.7% is Ghana's " +
      "housing and utilities inflation for the year to November 2026 (GSS); there is no official " +
      "house price index, so change it if building costs rise faster. Delete stages you don't need.",
    items: [
      "Land",
      "Site plan and survey",
      "Search, indenture and stamp duty",
      "Land title registration",
      "Building permit",
      "Foundation",
      "Walls to lintel",
      "Roofing",
      "Finishing (plaster, floors, doors, windows)",
      "Wiring and plumbing",
    ],
  },
  {
    key: "car",
    label: "Car",
    name: "Car",
    inflationPct: 14.4,
    notes:
      "14.4% is Ghana's transport inflation for the year to November 2026 (GSS). For an imported " +
      "car, GRA's duty estimator gives the duty; delete that item if buying a Ghana-used car.",
    items: [
      "Car price",
      "Import duty and clearing (if imported)",
      "DVLA registration and number plates",
      "First year's insurance",
      "Roadworthy and emissions test",
      "Repairs and servicing buffer",
    ],
  },
];

let seq = 0;

/** One empty item per cost, each with an id the API accepts. */
export function templateItems(names: string[]): FundItem[] {
  return names.map((name) => {
    seq += 1;
    return {
      id: `t${Date.now().toString(36)}${seq.toString(36)}`,
      name,
      budgetMinor: 0,
      ceilingMinor: 0,
      boughtMinor: null,
      boughtOn: "",
    };
  });
}
