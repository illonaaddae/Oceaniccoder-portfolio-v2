/* global module, setTimeout, clearTimeout, AbortController */
// The day's cedi rates against the US dollar, pound and euro, for Finance's
// rates card and for counting USD client payments. Fetched on the server once
// a UTC day from ExchangeRate-API's free, keyless endpoint and kept as a
// `rate` record, so the chart's history grows from the first day.
//
// These are mid-market rates, not the Bank of Ghana's: for following the
// cedi, not trading. The free terms ask for a visible attribution link.

const RATES_URL = "https://open.er-api.com/v6/latest/USD";
const SOURCE = "https://www.exchangerate-api.com";
// A small static file: a source slower than this is treated as down.
const TIMEOUT_MS = 4000;
/** After a failed fetch, loads don't ask again for this long. */
const COOLDOWN_MS = 15 * 60 * 1000;
// Cedis per unit outside this is a wrong unit or a broken answer, not a rate.
const MIN_PLAUSIBLE = 1;
const MAX_PLAUSIBLE = 1000;
/** The most kept days `list` returns: enough for the chart's 8 weeks and then some. */
const KEPT_DAYS = 120;

const positive = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
const round4 = (n) => Math.round(n * 10000) / 10000;

/** One day's rate record from the endpoint's answer, or throws. */
function parseRates(body, day, now) {
  const rates = body && typeof body === "object" ? body.rates : null;
  if (body?.result !== "success" || !rates || typeof rates !== "object")
    throw new Error("The rates answer wasn't usable.");
  const { GHS, GBP, EUR } = rates;
  if (![GHS, GBP, EUR].every(positive)) throw new Error("The rates answer is missing a rate.");
  const record = {
    id: `rate-${day}`,
    kind: "rate",
    day,
    usd: round4(GHS),
    gbp: round4(GHS / GBP),
    eur: round4(GHS / EUR),
    source: SOURCE,
    fetchedAt: now.toISOString(),
  };
  if (![record.usd, record.gbp, record.eur].every((n) => n >= MIN_PLAUSIBLE && n <= MAX_PLAUSIBLE))
    throw new Error("The rates answer is out of any plausible range.");
  return record;
}

/** The endpoint's JSON, or throws (bad status, no answer before the deadline). */
async function fetchRates({ fetch, timeoutMs = TIMEOUT_MS }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(RATES_URL, { signal: controller.signal });
    if (!res.ok) throw new Error("The rates source answered with an error.");
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { parseRates, fetchRates, RATES_URL, SOURCE, KEPT_DAYS, COOLDOWN_MS };
