import { describe, expect, it, vi } from "vitest";
import { parseRates, fetchRates, RATES_URL } from "./rates.js";

// The provider's snapshot: published 00:02 UTC on 7 Dec, next one 00:02 UTC on 8 Dec.
const LAST = Date.UTC(2026, 11, 7, 0, 2) / 1000;
const NEXT = Date.UTC(2026, 11, 8, 0, 2) / 1000;
const body = (rates, extra = {}) => ({
  result: "success",
  time_last_update_unix: LAST,
  time_next_update_unix: NEXT,
  rates: { USD: 1, ...rates },
  ...extra,
});
const NOW = new Date("2026-12-07T09:00:00.000Z");

describe("parseRates", () => {
  it("gives cedis per US dollar, pound and euro, to 4 decimals", () => {
    expect(parseRates(body({ GHS: 12, GBP: 0.8, EUR: 0.9 }), NOW)).toEqual({
      id: "rate-2026-12-07",
      kind: "rate",
      day: "2026-12-07",
      usd: 12,
      gbp: 15,
      eur: 13.3333,
      source: "https://www.exchangerate-api.com",
      fetchedAt: "2026-12-07T09:00:00.000Z",
      nextUpdateAt: "2026-12-08T00:02:00.000Z",
    });
  });

  it("dates the rates by the provider's snapshot, not by when they were fetched", () => {
    // Fetched just after midnight, before the provider's 8 Dec update.
    const early = new Date("2026-12-08T00:01:00.000Z");
    const rate = parseRates(body({ GHS: 12, GBP: 0.8, EUR: 0.9 }), early);
    expect(rate.day).toBe("2026-12-07");
    expect(rate.id).toBe("rate-2026-12-07");
  });

  it("asks again in an hour when the provider doesn't say when it next updates", () => {
    const rate = parseRates(
      body({ GHS: 12, GBP: 0.8, EUR: 0.9 }, { time_next_update_unix: undefined }),
      NOW,
    );
    expect(rate.nextUpdateAt).toBe("2026-12-07T10:00:00.000Z");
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
      // No snapshot time, or one that isn't a time.
      body({ GHS: 12, GBP: 0.8, EUR: 0.9 }, { time_last_update_unix: undefined }),
      body({ GHS: 12, GBP: 0.8, EUR: 0.9 }, { time_last_update_unix: "yesterday" }),
      body({ GHS: 12, GBP: 0.8, EUR: 0.9 }, { time_last_update_unix: -5 }),
      null,
      "nope",
    ])
      expect(() => parseRates(bad, NOW)).toThrow();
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
