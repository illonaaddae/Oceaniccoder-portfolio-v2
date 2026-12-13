import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("./adminHeaders", () => ({ adminHeaders: async () => ({}) }));
import { getTraffic, NOT_DEPLOYED } from "./insights";

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

describe("getTraffic", () => {
  it("explains a site that doesn't have the traffic reader yet", async () => {
    answer(404, {});
    await expect(getTraffic("2026-12-01", "2026-12-13")).rejects.toThrow(NOT_DEPLOYED);
  });

  it("passes on the server's own reason otherwise", async () => {
    answer(503, { error: "Cosmos is busy." });
    await expect(getTraffic("2026-12-01", "2026-12-13")).rejects.toThrow("Cosmos is busy.");
  });
});
