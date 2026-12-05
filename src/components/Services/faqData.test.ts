import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULE, DEFAULT_TERMS, standardMaintenancePlans } from "@/utils/quoteMath";
import { faqItems } from "./faqData";
import { addonServices } from "./servicesData";

// The public FAQ must match what quotes actually offer, so a price or payment
// change in the quote editor's defaults fails here until the FAQ is updated.
const answer = (q: RegExp) => {
  const item = faqItems.find((f) => q.test(f.question));
  if (!item) throw new Error(`No FAQ matching ${q}`);
  return item.answer;
};
const ghs = (minor: number) => `GHS\u00a0${(minor / 100).toLocaleString("en-US")}`;

describe("services FAQ", () => {
  it("quotes each standard maintenance plan at its real price", () => {
    const text = answer(/maintenance/i);
    for (const plan of standardMaintenancePlans()) {
      expect(text).toContain(`${plan.name} (${ghs(plan.monthlyMinor ?? 0)}/month)`);
    }
    expect(text).not.toMatch(/\$\s?\d/);
  });

  it("starts the maintenance add-on at the cheapest standard plan", () => {
    const cheapest = Math.min(...standardMaintenancePlans().map((p) => p.monthlyMinor ?? 0));
    const addon = addonServices.find((a) => a.name === "Website Maintenance");
    expect(addon?.price).toBe(`From ${ghs(cheapest)}/month`);
  });

  it("states the default deposit and balance split", () => {
    const text = answer(/payment/i);
    for (const stage of DEFAULT_SCHEDULE) expect(text).toContain(`${stage.percent}%`);
  });

  it("gives the same invoice due period as the quote terms", () => {
    expect(DEFAULT_TERMS).toContain("within 7 days");
    expect(answer(/payment/i)).toContain("due within 7 days");
  });
});
