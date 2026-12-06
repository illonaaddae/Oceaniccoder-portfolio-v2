import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("./adminHeaders", () => ({
  adminHeaders: vi.fn().mockResolvedValue({ "Content-Type": "application/json" }),
}));

import { financeApi } from "./finance";
import type { ProfileInput } from "@/types/finance";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(body: object) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fetchMock);
  return () => JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);
}

const profile: ProfileInput = {
  salaries: [{ from: "2026-12", amountMinor: 600000 }],
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  startTransportMinor: 40000,
  startUpkeepMinor: 150000,
  transportCategory: "Transport",
  rentFundId: "rent",
  shortTermFundId: "",
  longTermFundId: "",
};

describe("financeApi payday plan calls", () => {
  it("posts saveProfile and savePlanMonth with the version", async () => {
    let sent = stubFetch({ profile: {} });
    await financeApi.saveProfile({ ...profile, expectedUpdatedAt: "t1" }, "v1");
    expect(sent()).toEqual({
      action: "saveProfile",
      ...profile,
      expectedUpdatedAt: "t1",
      version: "v1",
    });

    sent = stubFetch({ plan: {} });
    await financeApi.savePlanMonth({ month: "2026-12", overrides: { upkeepMinor: 200000 } }, "v2");
    expect(sent()).toEqual({
      action: "savePlanMonth",
      month: "2026-12",
      overrides: { upkeepMinor: 200000 },
      version: "v2",
    });
  });
});
