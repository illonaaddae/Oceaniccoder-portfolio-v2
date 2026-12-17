// Suggestions for the New fund form: a name for each kind, Start from picks
// for a purchase goal, and where the money can be held. Fixed data, no AI.
// Car and House rates and costs come from
// docs/superpowers/specs/2026-12-09-finance-research.md; update both together.

import type { SelectGroup } from "@/components/ui/CustomSelect";
import type { FundGroup, Institution } from "@/types/finance";
import { groupInstitutions } from "./BriefView";

/** The name a new fund of each kind starts with; a goal gets its name from a pick. */
export const KIND_NAMES: Record<FundGroup, string> = {
  wealth: "Personal wealth",
  emergency: "Emergency fund",
  rent: "Rent",
  goal: "",
};

export interface QuickPick {
  key: "laptop" | "phone" | "travel" | "car" | "house";
  label: string;
  name: string;
  inflationPct?: number;
  notes?: string;
  /** Cost names; their amounts start empty. */
  items?: string[];
}

export const QUICK_PICKS: QuickPick[] = [
  { key: "laptop", label: "Laptop", name: "Laptop" },
  { key: "phone", label: "Phone", name: "Phone" },
  { key: "travel", label: "Travel", name: "Travel" },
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
];

/** The Held at choice that opens a box for a place not on the list. */
export const OTHER_PLACE = "__other__";

/**
 * Held at's choices: her banks first, in her order, then the brief's
 * institutions in their usual groups without her banks, then Somewhere else.
 * Values are names, as `Fund.institution` stores the name.
 */
export function heldAtGroups(myBanks: Institution[], institutions: Institution[]): SelectGroup[] {
  const option = (i: Institution) => ({ value: i.name, label: i.name });
  // Values are names, so a name already offered isn't offered again.
  const seen = new Set<string>();
  const once = (list: Institution[]) =>
    list.filter((i) => !seen.has(i.name) && seen.add(i.name)).map(option);
  const mine = once(myBanks);
  const rest = groupInstitutions(institutions)
    .map((g) => ({ group: g.label, options: once(g.items) }))
    .filter((g) => g.options.length > 0);
  return [
    ...(mine.length ? [{ group: "Your banks", options: mine }] : []),
    ...rest,
    { group: "Other", options: [{ value: OTHER_PLACE, label: "Somewhere else" }] },
  ];
}
