# Finance planner, PR 3: cedi rates and the payday brief — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finance shows today's cedi rates against USD, GBP and EUR with a chart of recent weeks,
counts USD client payments at the day's rate, and writes one AI payday brief a month: the split
in plain words, current Ghana investment options for each pot from licensed institutions only
(each with its rate, date and source), one or two things to learn, and a note on the cedi.

**Architecture:**

- **Rates are fetched on the server once a day and kept.** The first Finance load of a UTC day
  fetches ExchangeRate-API's free daily rates and stores one `rate` record for the day. The chart
  is built from the stored days, so the history grows from the day this ships.
- **Rates, briefs and the brief counter live outside the version guard.** They are written with
  `repo.swap` (the record's own etag), like the CV's AI counter, so a rate fetch or a brief never
  makes an open form "stale".
- **The brief is one grounded Gemini call** to the native `generateContent` endpoint with the
  `google_search` tool and a JSON response schema. The server checks the answer: options from
  institutions not on the allow-list are dropped, and every rate needs an https source and a date.
- **Two ways to start a brief:** a button in Finance (admin) and the daily GitHub job (cron key),
  which writes one only on her payday when the month has none yet. Both go through one function
  that reserves the month's count first.

**Tech Stack:** React 19 + TS, Tailwind with the project's tokens, Recharts (already a
dependency), Vitest + Testing Library, Azure Functions (CommonJS), Cosmos `personal.finance`.

**Spec:** `docs/superpowers/specs/2026-12-06-finance-planner-design.md` (sections "The payday
brief (AI)", "Cedi rates", Anti-goals, Constraints "AI", "Left to the builder", "Licensed
institutions only", "USD quotes"). Earlier plans: `2026-12-06-finance-planner-pr1-payday-plan.md`,
`2026-12-07-finance-planner-pr2-client-payments.md`.

## Two PRs

- **PR 3a, cedi rates (Tasks 1–3).** Rates card, chart, and USD client payments counted at the
  day's rate (this also fixes Overview showing a USD entry as GH₵ 0.00).
- **PR 3b, the payday brief (Tasks 4–8).** Built on 3a, raised after 3a merges.

## Global Constraints

- Ghana cedis, integer pesewas; display with `cedis()` from `tabs/Finance/ui.tsx`.
- Spec, verbatim: "The brief is labelled as AI-written, every rate shows its source and the date it
  was checked, and it says it is not licensed financial advice."
- Spec, verbatim: "The brief only suggests institutions licensed by the Bank of Ghana, the SEC
  Ghana or the NPRA, or the Ghana Stock Exchange."
- Spec, verbatim: "The brief's prompt carries amounts only: no names, clients, employer or notes."
- Spec, verbatim: "There is a monthly cap and a kill switch." `FINANCE_AI=off` is the kill switch.
- Spec, verbatim: "It is a starting list for her review, not legal confirmation of anyone's
  licence."
- Rates are "for learning and following only; there is no trading."
- Every external call has a timeout; nothing external is called from the browser.
- Admin-only: new actions go through `/api/finance` (`requireAdmin`); the cron endpoint checks
  `CRON_SECRET` with `cronRefusal`.
- Design tokens only, WCAG 2.2 AA, 44px targets, checked at 390 and 1280 in light and dark.
- Commits `type(OC-0): …`, no AI attribution, no `--no-verify`, pre-PR gate before each PR.

## Builder's calls (for her review)

- **Rate source: ExchangeRate-API's free endpoint** (`https://open.er-api.com/v6/latest/USD`):
  keyless, updated once a day, includes GHS, GBP and EUR. Its terms ask for a visible
  attribution link, which the card shows. These are mid-market rates, not the Bank of Ghana's
  interbank rate: the Bank of Ghana page loads its table by script and has no stable feed, so it
  would break silently. The card says which rate it is.
- **GHS per unit:** USD = `rates.GHS`; GBP = `rates.GHS / rates.GBP`; EUR =
  `rates.GHS / rates.EUR`, kept to 4 decimals.
- **History starts the day this ships.** The free endpoint gives today only. The chart shows the
  last 8 weeks of stored days and says "Since <first day>" until 8 weeks exist.
- **USD client payments in the plan:** an expected USD entry with no cedis yet counts at the
  latest stored USD rate, rounded down to the pesewa, marked "≈ converted at <rate> on <date>".
  With no stored rate it still doesn't count (today's behaviour). Receiving still records the
  cedis that actually arrived.
- **Monthly cap: 3 briefs a calendar month** (the payday one plus two by hand), counted on a
  `brief-count-<YYYY-MM>` record before the AI is called; a failed call still counts.
  `FINANCE_BRIEF_MONTHLY_CAP` can lower or raise it.
- **Briefs are kept, read-only.** Each is its own record `brief-<YYYY-MM>-<n>`. The view shows
  the latest, with earlier ones this month and last month under "Earlier briefs".
- **Model and key:** `CV_AI_API_KEY` (the Gemini key the CV uses), model `FINANCE_AI_MODEL`,
  default `gemini-3.8-flash`. Grounding with Google Search on Gemini 3 is billed per search
  query, with 5,000 free a month shared across Gemini 3 models; 3 briefs a month use a few dozen.
- **Google's display rule:** grounded answers must show Google's "Search suggestions"
  (`searchEntryPoint.renderedContent`). The brief shows it in a sandboxed `iframe` (`srcdoc`,
  `sandbox="allow-popups allow-popups-to-escape-sandbox"`, no scripts), so its HTML can't touch
  the admin page.
- **Payday run:** a new job in the existing daily workflow `maintenance-offers.yml` calls
  `POST /api/finance-brief-due`. It writes a brief only when today (UTC, which is Ghana time) is
  her payday, or the month's last day when her payday is later than the month has days, and this
  month has no brief yet.
- **Allow-list:** `api/shared/finance/institutions.js`, seeded at build time from the regulators'
  own published lists (Bank of Ghana licensed banks, SEC Ghana licensed fund managers and
  collective investment schemes, NPRA, Ghana Stock Exchange; Treasury bills via the Bank of
  Ghana). Each entry keeps its official site and the list page and date it was checked. Nothing
  goes on it from memory. She can add or remove her own entries in Brief settings.
- **What the AI sees** (amounts only): the plan month, salary, each split line, the two pots'
  amounts this payday and balances, emergency fund balance and goal, rent still needed and
  whether it's at risk. No fund names, notes, institutions she uses, client names or quote
  details. The settings note says this, and that it goes to Google Gemini.

## Review Focus

- The AI names a bank or app that isn't on the allow-list, or makes up an institution id: the
  option is dropped, never shown.
- Two "Write a brief" presses at once at the cap's edge: only the presses within the cap reach
  the AI (parallel test).
- The rate source is down, slow or returns garbage (no GHS, a zero, a string): Finance still
  loads, the card shows the last stored day with its date, nothing invalid is stored.
- A brief link that isn't https (`javascript:`, `http:`, relative) is dropped, never rendered as
  a link.
- The payday job runs twice on payday (a retry): one brief, not two.

---

## PR 3a: cedi rates

### Task 1: Fetch and keep the day's rates

**Files:**

- Create: `api/shared/finance/rates.js`, `api/shared/finance/rates.test.js`
- Modify: `api/finance/actions.js` (`list`, `byKind`), `api/finance/index.js` (deps: `fetch`),
  `api/finance/finance.test.js`, `src/types/finance.ts`

**Interfaces:**

- Produces: `parseRates(body, day) → { id: "rate-<day>", kind: "rate", day, usd, gbp, eur, source: "https://www.exchangerate-api.com", fetchedAt }` (numbers, GHS per unit, 4 dp) or throws; `fetchRates({ fetch, now, timeoutMs = 8000 }) → body`.
- `list` returns `rates: Rate[]` (stored days, oldest first, at most the last 120), and fetches
  and stores today's when missing. `type Rate = { id; day; usd; gbp; eur; source; fetchedAt }`.

- [ ] **Step 1: Failing tests** in `rates.test.js`: `parseRates` derives GBP and EUR through USD
      (`{ rates: { GHS: 12, GBP: 0.8, EUR: 0.9 } }` → `usd 12, gbp 15, eur 13.3333`); refuses a
      missing, zero, negative or non-number GHS/GBP/EUR and `result !== "success"`. In
      `finance.test.js`: `list` with no rate today calls the fake fetch once and stores
      `rate-2026-12-07`; a second `list` that day doesn't fetch; a fetch that throws, times out or
      returns garbage still answers 200 with the stored days; the rate write does not change the
      ledger version (a form opened before still saves).
- [ ] **Step 2:** Run `npx vitest run api/finance api/shared/finance` → the new tests fail.
- [ ] **Step 3:** Implement. Store with `repo.swap(doc, null)`; a STALE from a parallel load that
      already stored the day is ignored. `byKind` collects `kind: "rate"`. The fetch uses an
      `AbortController` deadline.
- [ ] **Step 4:** Run the same command → pass.
- [ ] **Step 5:** Commit `feat(OC-0): keep the day's cedi rates`.

### Task 2: Count USD client payments at the day's rate

**Files:**

- Modify: `src/utils/finance/plan.ts`, `src/utils/finance/plan.test.ts`,
  `src/components/AdminDashboard/tabs/Finance/OverviewView.tsx`, `ExpectedView.tsx`,
  `ClientPayments.test.tsx`

**Interfaces:**

- Consumes: `data.rates` (Task 1).
- Produces: `cedisFor(entry, rates) → { amountMinor, convertedAt?: { rate, day } }` in `plan.ts`;
  every place that counted `e.amountMinor` for expected money uses it.

- [ ] **Step 1: Failing tests:** a USD entry with `foreignMinor: 50000`, `amountMinor: 0` and a
      stored `usd: 11.9066` counts as `595330` pesewas (rounded down) in the rent plan; with no
      stored rate it doesn't count; an entry with cedis entered counts its cedis, not the rate;
      Overview's "Expected, not counted yet" shows "US$500.00 ≈ GH₵ 5,953.30" instead of GH₵ 0.00;
      Expected shows "≈ converted at 11.9066 on 7 Dec".
- [ ] **Step 2:** Run `npx vitest run src/utils/finance src/components/AdminDashboard/tabs/Finance` → fail.
- [ ] **Step 3:** Implement with the latest stored day's `usd`.
- [ ] **Step 4:** Same command → pass.
- [ ] **Step 5:** Commit `feat(OC-0): count USD client payments at the day's rate`.

### Task 3: The rates card and chart, docs, gate, PR 3a

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/RatesCard.tsx`, `RatesCard.test.tsx`
- Modify: `OverviewView.tsx` (card under the plan summary), `CLAUDE.md` (none: no new env),
  the spec ("Decided while building PR 3")

- [ ] **Step 1: Failing tests:** the card shows "US$1 = GH₵ 11.91", "£1 = …", "€1 = …", the day
      ("Rates for 7 Dec 2026"), "Mid-market rates, not the Bank of Ghana rate. For following the cedi,
      not trading.", and the link "Rates By Exchange Rate API" to `https://www.exchangerate-api.com`;
      with two or more days a chart labelled "Cedis per US dollar, since 7 Dec 2026" with a currency
      switch (USD/GBP/EUR, real buttons with `aria-pressed`); with one day, no chart and "The chart
      starts once a few days are kept."; with none, "Rates couldn't be loaded today."
- [ ] **Step 2:** Run the card tests → fail.
- [ ] **Step 3:** Implement with Recharts `LineChart` in a `ResponsiveContainer`, a visually
      hidden table of the same points for screen readers, token colours only.
- [ ] **Step 4:** Tests pass; visual check 390/1280 light/dark.
- [ ] **Step 5:** Commit; run the pre-PR gate; PR 3a.

---

## PR 3b: the payday brief

### Task 4: The allow-list of licensed institutions

**Files:**

- Create: `api/shared/finance/institutions.js`, `institutions.test.js`
- Modify: `api/shared/finance/model.js` (`parseInstitution`), `api/finance/actions.js`
  (`saveInstitution`, `deleteInstitution`), `finance.test.js`, `src/types/finance.ts`,
  `src/services/api/finance.ts`

**Interfaces:**

- Produces: `SEED = [{ id, name, regulator: "BoG"|"SEC"|"NPRA"|"GSE", kinds: ("tbill"|"fixed_deposit"|"money_market"|"bond"|"unit_trust"|"mutual_fund"|"shares")[], url, listUrl, checkedOn }]`; `allowList(docs) → Institution[]` (seed plus her `kind: "institution"` records, minus seed ids she removed, recorded in `institution-removed` records).

- [ ] **Step 1: Research the seed** from the regulators' own pages only (fetch each list page;
      record its URL and today's date as `listUrl`/`checkedOn`). Entries with no official site are
      left out. Note in the file header that it is a starting list for her review.
      She keeps her savings in Achieve by Petra (DigiSave goals). Check Petra Securities Limited and
      the funds behind DigiSave (Plus Income Fund, managed by Black Star Advisors) and DigiSave Plus
      (Sentinel Ghana Fixed Income Trust, Sentinel Asset Management) on the SEC Ghana lists, and add
      each one found there, with the Achieve app as its provider link.
- [ ] **Step 2: Failing tests:** every seed entry has an https `url` and `listUrl`, a known
      regulator, at least one kind and a unique id; `saveInstitution` validates name (1–80),
      regulator, kinds, https url; removing a seed entry hides it from `allowList`; versioned writes.
- [ ] **Step 3–4:** Implement; tests pass.
- [ ] **Step 5:** Commit `feat(OC-0): the licensed institutions the brief may name`.

### Task 5: The brief's prompt, the Gemini call and the answer check

**Files:**

- Create: `api/shared/finance/brief.js`, `brief.test.js`

**Interfaces:**

- Produces:
  - `briefConfig(env) → { enabled, apiKey, model, cap, off }` (`off` when `FINANCE_AI === "off"`).
  - `briefFacts({ data, profile, today }) → object` (amounts only, from `paydayPlan` on the
    server: port the pure maths it needs or call a shared JS copy; Task 5 decides and rules).
  - `buildBriefRequest(facts, allowList) → generateContent body` with `tools: [{ google_search: {} }]` and a JSON response schema:
    `{ split: string, pots: [{ pot: "shortTerm"|"longTerm", options: [{ institutionId, product, kind, ratePct, rateAsOf, sourceUrl, providerUrl, fit }] }], learn: [{ title, url }], cedi: string }`
    (check the exact `generationConfig` field names against the Gemini docs while building).
  - `requestBrief({ config, fetch, body, deadlineMs = 40000 }) → { json, grounding: { chunks: [{ title, uri }], suggestionsHtml }, usage }` or `HttpError` (429 → 503 "busy", 401/403 → 502 "check the key", timeout → 503).
  - `checkBrief(json, allowList) → Brief` : drops options whose `institutionId` isn't on the list,
    without an https `sourceUrl` or a `rateAsOf` date, or whose `providerUrl` isn't https; drops
    non-https learn links; caps text lengths; refuses an answer with no `split`.

- [ ] **Step 1: Failing tests:** `briefFacts` output, serialised, contains none of: fund names,
      notes, the transport category, client names, quote numbers (fixture full of them);
      `checkBrief` drops an unknown institution, a `javascript:` and an `http:` link, an option with
      no date; `requestBrief` maps 429/401/timeout; the request body carries `google_search` and the
      `x-goog-api-key` header, never the key in the URL.
- [ ] **Step 2–4:** Fail, implement, pass.
- [ ] **Step 5:** Commit `feat(OC-0): write and check the payday brief`.

### Task 6: Writing a brief: the button, the cap and the payday job

**Files:**

- Create: `api/finance-brief-due/index.js`, `function.json`, `finance-brief-due.test.js`
- Modify: `api/finance/actions.js` (`writeBrief`), `api/finance/index.js` (deps), `finance.test.js`,
  `.github/workflows/maintenance-offers.yml` (new job), `src/services/api/finance.ts`

**Interfaces:**

- Produces: `writeBriefFor(deps, { now, by: "owner"|"payday" }) → { brief, left }`; action
  `writeBrief` → `{ brief, left }`; `list` adds `briefs` (this and last month) and `briefsLeft`.
- Records: `brief-count-<YYYY-MM>` `{ n }` via `readOne`/`swap`; `brief-<YYYY-MM>-<n>` `{ kind: "brief", month, by, createdAt, model, ...Brief, sources, suggestionsHtml }` via `swap`.

- [ ] **Step 1: Failing tests:** off/missing key → 503 and no call; the count goes up before the
      call and a failed call still counts; at the cap → 429 "You've had this month's 3 briefs. The
      next comes on payday next month." with no call; 5 parallel `writeBrief` calls with 2 left reach
      the AI at most twice; the cron endpoint refuses without the key (401) and off GET (405), writes
      on payday when the month has none, does nothing on another day or when one exists, and a
      second run that day writes nothing; payday 31 in a 30-day month runs on the 30th.
- [ ] **Step 2–4:** Fail, implement, pass. The workflow job copies the existing jobs' shape
      (secret check, `curl -fsS -X POST -H "x-cron-key: …"`), with `permissions: {}` unchanged.
- [ ] **Step 5:** Commit `feat(OC-0): write a brief by hand or on payday, within the month's cap`.

### Task 7: The Brief view

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/BriefView.tsx`, `BriefView.test.tsx`
- Modify: `FinanceTab.tsx` (view "Brief" after "Plan"), `useFinance.ts`

- [ ] **Step 1: Failing tests:** "Written by AI (Google Gemini) on <date>. Not licensed financial
      advice. Check the rate with the provider before you invest." above the brief; each pot lists its
      options with product, rate "x% a year", "Checked <date>", a "Source" link and the provider
      link (new tab, `rel="noopener noreferrer"`); learn links; the cedi note; "Search suggestions
      from Google" iframe with `sandbox` and a title; "Write a brief" shows "<n> left this month",
      is disabled at 0 with the reason, announces "Writing your brief…" and then "Brief ready" via
      the live region, and focuses the new brief's heading; with no AI key or off, the button is
      replaced by "The brief isn't set up."; "Earlier briefs" lists older ones; Brief settings holds
      the allow-list (add, remove, date checked) and the privacy note.
- [ ] **Step 2–4:** Fail, implement (skeleton while writing, a 40 s wait is expected), pass.
- [ ] **Step 5:** Commit `feat(OC-0): the Brief view`.

### Task 8: Docs, gate, PR 3b

- [ ] `CLAUDE.md` env table: `FINANCE_AI` (`off` kill switch), `FINANCE_AI_MODEL`,
      `FINANCE_BRIEF_MONTHLY_CAP`; note the brief reuses `CV_AI_API_KEY` and the daily workflow's
      `CRON_SECRET`.
- [ ] Spec: "Decided while building PR 3".
- [ ] Pre-PR gate including the Supply chain lane (workflow change), Cost & abuse (parallel cap
      test) and Compliance (AI label, not advice, data sent). PR 3b.
