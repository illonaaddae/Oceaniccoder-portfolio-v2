/* global module, setTimeout, clearTimeout, AbortController */
// The day's cedi rates against the US dollar, pound and euro, for Finance's
// rates card and for counting USD client payments. Fetched on the server from
// ExchangeRate-API's free, keyless endpoint, which publishes one snapshot a
// day, and kept as a `rate` record under the snapshot's own UTC day, so the
// chart's history grows from the first day.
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
/** When the provider doesn't say when its next snapshot is due, ask again after this. */
const RETRY_MS = 60 * 60 * 1000;
/** The most kept days `list` returns: enough for the chart's 8 weeks and then some. */
const KEPT_DAYS = 120;

const positive = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
const round4 = (n) => Math.round(n * 10000) / 10000;

/**
 * The rate record for the snapshot in the endpoint's answer, or throws. It is
 * dated by the snapshot's publication time, not by `now`: just after midnight
 * the provider still serves yesterday's rates. `nextUpdateAt` says when a new
 * snapshot is due, so loads before then don't ask again.
 */
function parseRates(body, now) {
  const rates = body && typeof body === "object" ? body.rates : null;
  if (body?.result !== "success" || !rates || typeof rates !== "object")
    throw new Error("The rates answer wasn't usable.");
  const published = body.time_last_update_unix;
  if (!positive(published)) throw new Error("The rates answer has no snapshot time.");
  const day = new Date(published * 1000).toISOString().slice(0, 10);
  const next = body.time_next_update_unix;
  const nextUpdateAt = new Date(
    positive(next) && next > published ? next * 1000 : now.getTime() + RETRY_MS,
  ).toISOString();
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
    nextUpdateAt,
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
