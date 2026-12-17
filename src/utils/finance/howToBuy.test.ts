import { describe, expect, it } from "vitest";
import type { BriefOption, Institution, InvestmentKind } from "@/types/finance";
import { BANK_ROUTES, HOW_TO_BUY, KIND_LABELS, isStale, routesFor } from "./howToBuy";

const bank = (id: string, name: string): Institution => ({
  id,
  name,
  regulator: "BoG",
  kinds: ["fixed_deposit"],
  url: `https://${id}.example/`,
  listUrl: "https://www.bog.gov.gh/list",
  checkedOn: "2026-12-08",
});
const absa = bank("bog-absa-bank-ghana-ltd", "Absa Bank Ghana LTD");
const stanbic = bank("bog-stanbic-bank-ghana-limited", "Stanbic Bank Ghana Limited");
const fidelity = bank("bog-fidelity-bank-ghana-ltd", "Fidelity Bank (Ghana) LTD");

const option = (fields: Partial<BriefOption>): BriefOption => ({
  institutionId: "bog-treasury",
  institutionName: "Government of Ghana Treasury bills and bonds (via Bank of Ghana)",
  regulator: "BoG",
  product: "91-day Treasury bill",
  kind: "tbill",
  ratePct: 4.76,
  rateAsOf: "2026-12-11",
  sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates/",
  providerUrl: "https://www.bog.gov.gh/",
  fit: "",
  ...fields,
});

const kinds = Object.keys(KIND_LABELS) as InvestmentKind[];
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

describe("how to buy", () => {
  it("has an about line for every kind, and a sourced, dated general route for all but fixed deposits", () => {
    for (const kind of kinds) {
      const g = HOW_TO_BUY[kind];
      expect(g.about.length).toBeGreaterThan(0);
      if (kind === "fixed_deposit") continue;
      expect(g.general?.steps.length).toBeGreaterThan(0);
      expect(g.general?.sourceUrl).toMatch(/^https:\/\//);
      expect(isDay(g.general?.checkedOn ?? "")).toBe(true);
    }
  });

  it("dates and sources every bank route", () => {
    for (const routes of Object.values(BANK_ROUTES))
      for (const route of Object.values(routes)) {
        expect(route.steps.length).toBeGreaterThan(0);
        expect(route.sourceUrl).toMatch(/^https:\/\//);
        expect(isDay(route.checkedOn ?? "")).toBe(true);
      }
  });

  it("puts her banks first, in her order, for a Treasury bill", () => {
    const r = routesFor(option({}), [stanbic, absa]);
    expect(r.mine.map((m) => m.bank.id)).toEqual([stanbic.id, absa.id]);
    expect(r.mine[1].route).toBe(BANK_ROUTES[absa.id].tbill);
    expect(r.general).toBe(HOW_TO_BUY.tbill.general);
  });

  it("gives a bank with no written steps no route, not someone else's", () => {
    const r = routesFor(option({ kind: "bond" }), [fidelity]);
    expect(r.mine).toEqual([{ bank: fidelity, route: null }]);
  });

  it("gives a fixed deposit at another bank only that bank's own steps", () => {
    const r = routesFor(
      option({
        kind: "fixed_deposit",
        institutionId: fidelity.id,
        institutionName: fidelity.name,
        providerUrl: fidelity.url,
      }),
      [absa, stanbic],
    );
    expect(r.mine).toEqual([]);
    expect(r.general.title).toBe(`At ${fidelity.name}`);
    expect(r.general.sourceUrl).toBe(fidelity.url);
  });

  it("gives a fixed deposit at one of her banks that bank's written steps", () => {
    const r = routesFor(
      option({ kind: "fixed_deposit", institutionId: absa.id, institutionName: absa.name }),
      [stanbic, absa],
    );
    expect(r.mine).toEqual([{ bank: absa, route: BANK_ROUTES[absa.id].fixed_deposit }]);
  });

  it("gives a bond from a fund manager its provider's way in, not the government auction", () => {
    const r = routesFor(
      option({
        kind: "bond",
        institutionId: "sec-sentinel-ghana-fixed-income-trust",
        institutionName: "Sentinel Ghana Fixed Income Trust",
        regulator: "SEC",
        providerUrl: "https://sentinel.example/",
      }),
      [absa],
    );
    expect(r.viaBanks).toBe(false);
    expect(r.mine).toEqual([]);
    expect(r.about).not.toMatch(/auction|Bank of Ghana/i);
    expect(r.general.title).toBe("Through Sentinel Ghana Fixed Income Trust");
    expect(r.general.sourceUrl).toBe("https://sentinel.example/");
  });

  it("keeps the government route and her banks for a Treasury bond", () => {
    const r = routesFor(option({ kind: "bond", product: "2-year bond" }), [absa]);
    expect(r.viaBanks).toBe(true);
    expect(r.about).toBe(HOW_TO_BUY.bond.about);
    expect(r.mine[0].route).toBe(BANK_ROUTES[absa.id].bond);
  });

  it("gives a fund or shares no bank routes", () => {
    expect(routesFor(option({ kind: "unit_trust" }), [absa]).mine).toEqual([]);
    expect(routesFor(option({ kind: "shares" }), [absa]).mine).toEqual([]);
  });

  it("calls steps stale after 180 days", () => {
    expect(isStale("2026-06-19", "2026-12-17")).toBe(true);
    expect(isStale("2026-06-20", "2026-12-17")).toBe(false);
  });
});
