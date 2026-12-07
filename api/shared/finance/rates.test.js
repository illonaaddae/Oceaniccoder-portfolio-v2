import { describe, expect, it, vi } from "vitest";
import { parseRates, fetchRates, RATES_URL } from "./rates.js";

const body = (rates, extra = {}) => ({ result: "success", rates: { USD: 1, ...rates }, ...extra });
const NOW = new Date("2026-12-07T09:00:00.000Z");

describe("parseRates", () => {
  it("gives cedis per US dollar, pound and euro, to 4 decimals", () => {
    expect(parseRates(body({ GHS: 12, GBP: 0.8, EUR: 0.9 }), "2026-12-07", NOW)).toEqual({
      id: "rate-2026-12-07",
      kind: "rate",
      day: "2026-12-07",
      usd: 12,
      gbp: 15,
      eur: 13.3333,
      source: "https://www.exchangerate-api.com",
      fetchedAt: "2026-12-07T09:00:00.000Z",
    });
  });

  it("refuses an answer it can't trust", () => {
    for (const bad of [
      body({ GHS: 12, GBP: 0.8, EUR: 0.9 }, { result: "error" }),
      body({ GBP: 0.8, EUR: 0.9 }),
      body({ GHS: 0, GBP: 0.8, EUR: 0.9 }),
      body({ GHS: -1, GBP: 0.8, EUR: 0.9 }),
      body({ GHS: "12", GBP: 0.8, EUR: 0.9 }),
      body({ GHS: 12, EUR: 0.9 }),
      body({ GHS: 12, GBP: 0.8, EUR: Infinity }),
      // A wrong unit: cedis per unit far outside anything plausible.
      body({ GHS: 0.0001, GBP: 0.8, EUR: 0.9 }),
      body({ GHS: 12000, GBP: 0.8, EUR: 0.9 }),
      body({ GHS: 12, GBP: 0.00001, EUR: 0.9 }),
      null,
      "nope",
    ])
      expect(() => parseRates(bad, "2026-12-07", NOW)).toThrow();
  });
});

describe("fetchRates", () => {
  it("asks the free daily endpoint and returns its JSON", async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => body({ GHS: 12 }) }));
    expect((await fetchRates({ fetch })).rates.GHS).toBe(12);
    expect(fetch.mock.calls[0][0]).toBe(RATES_URL);
    expect(fetch.mock.calls[0][1].signal).toBeDefined();
  });

  it("fails on a bad status, and gives up after the deadline", async () => {
    await expect(fetchRates({ fetch: async () => ({ ok: false }) })).rejects.toThrow();
    const hanging = (_url, { signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    await expect(fetchRates({ fetch: hanging, timeoutMs: 10 })).rejects.toThrow();
  });
});
