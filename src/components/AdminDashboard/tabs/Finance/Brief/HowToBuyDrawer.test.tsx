import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { BriefOption, Institution } from "@/types/finance";
import { HowToBuyDrawer } from "./HowToBuyDrawer";

const absa: Institution = {
  id: "bog-absa-bank-ghana-ltd",
  name: "Absa Bank Ghana LTD",
  regulator: "BoG",
  kinds: ["fixed_deposit"],
  url: "https://www.absa.com.gh/",
  checkedOn: "2026-12-08",
};
const option: BriefOption = {
  institutionId: "bog-treasury",
  institutionName: "Bank of Ghana",
  regulator: "BoG",
  product: "91-day Treasury bill",
  kind: "tbill",
  ratePct: 4.76,
  rateAsOf: "2026-12-11",
  sourceUrl: "https://www.bog.gov.gh/rates",
  providerUrl: "https://www.bog.gov.gh/",
  fit: "",
};

describe("HowToBuyDrawer", () => {
  it("warns when the steps were checked more than 180 days ago", () => {
    render(
      <HowToBuyDrawer option={option} myBanks={[absa]} today="2027-07-01" onClose={() => {}} />,
    );
    expect(
      screen.getAllByText("These steps were checked on 17 Dec 2026 and may have changed.").length,
    ).toBeGreaterThan(0);
  });

  it("doesn't warn while the steps are recent", () => {
    render(
      <HowToBuyDrawer option={option} myBanks={[absa]} today="2027-01-10" onClose={() => {}} />,
    );
    expect(screen.queryByText(/may have changed/)).toBeNull();
  });
});
