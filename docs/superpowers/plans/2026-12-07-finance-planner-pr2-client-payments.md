# Finance planner, PR 2: client payments — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Client money the site already knows about (quote payment stages and standalone
invoices) appears in Finance → Expected by itself, counts in the plan, and is confirmed with one
tap once the client pays; money not pointed at a fund gets a suggested split; the rent goal rolls
over to next year once rent is paid.

**Architecture:**

- **Server reads, never writes, the site's records.** A new read-only source reads accepted
  quotes, successful payments and invoices from the Cosmos `portfolio` database. A pure function
  turns them into "client payments", each with a stable `linkKey`.
- **One action syncs them into Expected.** `syncClientPayments` creates an Expected entry for
  each client payment not yet in the ledger (fixed id from the link, so overlapping syncs can't
  add it twice), marks linked entries paid when the site records a payment, and cancels linked
  entries whose quote was cancelled. The client calls it after every load, so the owner never
  imports by hand.
- **Everything else is the existing ledger:** receiving still makes the income and deposit
  transactions, under the version guard. The split and the rent payment are the same kind of
  one-batch write.

**Tech Stack:** React 19 + TS, Tailwind with the project's tokens, Vitest + Testing Library,
Azure Functions (CommonJS), Cosmos `personal` (finance ledger) and `portfolio` (quotes, payments,
invoices, read only).

**Spec:** `docs/superpowers/specs/2026-12-06-finance-planner-design.md` (sections "Client money
as it arrives", "Builder's calls from the design review": Client payments, Dates, USD quotes,
Rent after renewal). PR 1's plan: `docs/superpowers/plans/2026-12-06-finance-planner-pr1-payday-plan.md`.

## Two PRs

- **PR 2a, client payments in Expected (Tasks 1–4).** The part the owner is waiting for: West
  Africa Wander's balance shows up pointed at nothing until she points it at rent, then counts.
- **PR 2b, the split and rent rollover (Tasks 5–7).** Built on 2a, raised after 2a merges.

## Global Constraints

- Ghana cedis, integer pesewas; display with `cedis()` from `tabs/Finance/ui.tsx`.
- Balances are never stored; they come from transactions (`fundBalances`).
- Every owner write sends `version`; replacing edits send `expectedUpdatedAt`, as existing actions
  do. `syncClientPayments` is the one exception (see Task 2): it writes only what it derives from
  the site's records, never values from the screen.
- Spec, verbatim: "They are imported into the existing Expected list. There is one list, and each
  imported entry keeps a link to its quote stage or invoice, so it is never added twice."
- Spec, verbatim: "Invoices raised for a quote stage are the same money as that stage, so only
  standalone invoices are imported separately."
- Spec, verbatim: "When the site records a payment (Paystack or Mark paid), the entry shows
  "Paid. Confirm received" and she confirms with one tap. Nothing is put into a fund until she
  confirms."
- Spec, verbatim: "A stage with no date yet (a later stage not yet due) is listed but doesn't
  count in the plan until she gives it an expected date or it falls due."
- Spec, verbatim: "Once the renewal is paid, the target date moves a year ahead with the same
  amount, and the app asks her to confirm the new amount, since rent can rise."
- Client payments are "read on the server only; nothing new is stored there" (the `portfolio`
  database). The finance ledger stays admin-only behind the existing `/api/finance` rule.
- Design tokens only, WCAG 2.2 AA, 44px targets, checked at 390 and 1280 in light and dark.
- Commits `type(OC-0): …`, no AI attribution, no `--no-verify`, pre-PR gate before each PR.

## Decisions this plan makes (builder's calls, for the owner's review)

1. **Which quote stages are imported:** stages of accepted quotes that are not yet paid ("due"
   or "later"). Stages already paid before this ships are past income and aren't imported.
2. **The date an imported stage counts from** is the day it became due (`dueAt`, as a date);
   a "later" stage has no date and so doesn't count until it falls due. Sync fills the date in
   when it falls due, but never changes a date or amount the owner has set.
3. **Which invoices are imported:** rows in `invoices` with status `sent`, not archived, whose
   number doesn't start with `Q-` (quote-stage invoice numbers are `Q-YYYY-NNNN-INV-n`, which are
   the same money as the stage). Drafts are skipped.
4. **Imported entries start pointed at no fund.** The owner points them (West Africa Wander at the
   Rent fund). The import can't know where she wants each payment to go.
5. **USD payments** are imported with their dollar amount shown and a cedi amount of 0, so they
   don't count until she enters the cedis ("Add the cedi amount to count it"). The automatic
   conversion at the day's rate needs the cached rates from PR 3, and is added there.
6. **Paid on the site:** sync sets `sitePaidOn` (the payment's date). The entry still counts in
   the plan, is never shown as late, and shows **Paid. Confirm received**. For a cedi entry
   pointed at a fund, that button records it in one tap (amount = the entry's amount, date =
   `sitePaidOn`, into its fund). Otherwise it opens the receive form, filled in.
7. **Cancelled quote:** sync cancels its linked entries that are still expected and unpaid.
8. **Linking a hand-typed entry:** a hand-typed entry has **Same as…**, listing imported entries
   still expected. Linking keeps her entry's fund, date and note, takes the imported entry's
   link and amount (her amount for a USD one), and removes the imported entry.
9. **Suggested split (2b):** rent first, up to what rent still needs; then
   `clientEmergencySharePct` (default 50%) of the rest to the Emergency fund, only up to its
   target; the rest to investing, split by the existing short-term share. A share whose fund
   isn't set up stays as cash. She can change every line before saving.
10. **Paying rent (2b):** **Record rent paid** spends from the Rent fund (`fund_spend`, category
    "Rent") and moves the target date a year ahead (29 Feb becomes 28 Feb), with the target set
    to the "Next year's rent" she confirms (default: the same amount). One batch.

## Review Focus

1. **Sync running twice at once** (two tabs, or Refresh pressed during a sync) must not create two
   entries for one stage. Pinned in Task 2 by a test that runs two syncs against the same fake
   repo and checks one entry.
2. **A hand-typed entry already exists for West Africa Wander when this ships.** Sync will still
   import the stage, so she sees two until she links them. The plan must not count both as rent:
   the imported one starts pointed at no fund (decision 4), so only hers counts. Pinned in Task 3:
   a rent-status test with both present counts her amount once.
3. **The portfolio read failing** (Cosmos throttled, a bad quote row) must not break the Finance
   tab: the ledger still loads, and a quiet notice says client payments couldn't be checked.
   Pinned in Task 4.
4. **Undo after a one-tap confirm** (`unreceiveExpected`) must leave the entry linked and still
   paid on the site, so it shows Confirm received again and sync doesn't import a second copy.
   Pinned in Task 2.
5. **A suggested split that adds up to more than the amount** after she edits a line is refused
   on the client and the server. Pinned in Task 5.

---

## PR 2a: client payments in Expected

### Task 1: Read the site's client payments (server, pure + source)

**Files:**

- Create: `api/shared/finance/clientPayments.js`
- Create: `api/shared/finance/clientPayments.test.js`
- Modify: `api/shared/quotes/repo.cosmos.js` (export `toQuote`)

**Interfaces:**

- Consumes: `stageStates(quote, payments, nowMs)` and `invoiceNumber` format from
  `api/shared/quotes/model.js`; `toQuote` from `repo.cosmos.js`.
- Produces:
  - `clientPaymentsFrom({ quotes, payments, invoices }, now: Date) -> ClientPayment[]`, where
    `ClientPayment = { linkKey: string, link: { type: "stage", quoteId, stageId, quoteNumber } |
{ type: "invoice", invoiceId, invoiceNumber }, source: string, currency: "GHS" | "USD",
amountMinor: number, dueOn: string /* YYYY-MM-DD or "" */, paidOn: string /* or "" */,
cancelled: boolean }`.
  - `linkKey`: `stage:<quoteId>:<stageId>` or `invoice:<invoiceId>`.
  - `entryIdFor(linkKey) -> string`: `cp-stage-<quoteId>-<stageId>` / `cp-invoice-<invoiceId>`,
    which passes `M.id` (`/^[A-Za-z0-9_-]{1,64}$/`).
  - `createCosmosClientPaymentsSource(db) -> { read(): Promise<{ quotes, payments, invoices }> }`.

- [ ] **Step 1: Write the failing tests** in `clientPayments.test.js`:
  - `"lists the unpaid stages of an accepted quote"`: quote `{ id: "q1", quoteNumber:
"Q-2026-0003", clientName: "West Africa Wander", status: "accepted", currency: "GHS",
totalMinor: 2_000_000, respondedAt: "2026-11-22T10:00:00Z", schedule: deposit 60 / balance 40,
payState: { due: { balance: "2026-11-29T09:00:00Z" } } }` with a success payment for
    `deposit` → one item: `linkKey "stage:q1:balance"`, `amountMinor 800_000`,
    `dueOn "2026-11-29"`, `paidOn ""`, `source "West Africa Wander · Q-2026-0003 Balance"`.
  - `"gives a later stage no date"`: balance not in `payState.due` → `dueOn ""`.
  - `"reports the paid date of a stage paid after import"` is the same shape with `paidOn`:
    imported stages are returned paid too, so sync can mark them; `paidOn` is the payment's
    `paidAt` as a date. (Sync, not this function, decides not to create paid ones.)
  - `"flags the stages of a cancelled quote"`: status `cancelled` → items with `cancelled: true`.
  - `"skips drafts, sent, declined and expired quotes"`.
  - `"lists sent standalone invoices"`: `{ id: "i1", invoiceNumber: "INV-2026-0007",
clientName: "Ama", status: "sent", currency: "GHS", total: 1500.5, dueDate: "2026-12-20" }` →
    `amountMinor 150_050`, `dueOn "2026-12-20"`, `source "Ama · INV-2026-0007"`.
  - `"marks a paid invoice with its payment date"`: status `paid` plus a success payment row
    `{ kind: "invoice", invoiceNumber: "INV-2026-0007", paidAt: "2026-12-21T…" }` → `paidOn
"2026-12-21"`; with no payment row, `paidOn` is the invoice's `updatedAt` date.
  - `"skips quote-stage invoices, drafts and archived invoices"`: numbers starting `Q-`, status
    `draft`, `archivedAt` set.
  - `"keeps USD as USD"`: a USD quote → `currency "USD"`, `amountMinor` in cents.
  - `"entryIdFor gives an id the ledger accepts"`: `entryIdFor("stage:q1:balance") ===
"cp-stage-q1-balance"` and it matches `/^[A-Za-z0-9_-]{1,64}$/`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run api/shared/finance/clientPayments.test.js`
Expected: FAIL, cannot find module `./clientPayments`.

- [ ] **Step 3: Implement `clientPaymentsFrom`, `entryIdFor` and
      `createCosmosClientPaymentsSource`**

  Stages come from `stageStates(quote, quotePayments, now.getTime())` with only that quote's
  `kind: "quote"` payments (match on `quoteNumber`). The source runs three queries:
  - quotes: `SELECT * FROM c WHERE c.status IN ("accepted", "cancelled")`, mapped with `toQuote`;
  - payments: `SELECT * FROM c WHERE c.status = "success" AND (c.kind = "quote" OR c.kind =
"invoice")`;
  - invoices: `SELECT * FROM c WHERE c.status IN ("sent", "paid")`.

  Currency other than "USD" on an invoice is treated as GHS only if it is "GHS"; any other
  currency is skipped (the site only issues GHS and USD).

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run api/shared/finance/clientPayments.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/shared/finance/clientPayments.js api/shared/finance/clientPayments.test.js api/shared/quotes/repo.cosmos.js
git commit -m "feat(OC-0): read client payments from quotes and invoices for Finance"
```

### Task 2: Sync and link actions (server)

**Files:**

- Modify: `api/shared/finance/model.js` (expected fields)
- Modify: `api/finance/actions.js` (`syncClientPayments`, `linkExpected`, receive/undo keep links)
- Modify: `api/finance/index.js` (pass `deps` to actions; `clientPayments` dep)
- Test: `api/finance/finance.test.js`

**Interfaces:**

- Consumes: Task 1's `clientPaymentsFrom`, `entryIdFor`, `createCosmosClientPaymentsSource`;
  `getDatabase()` from `api/shared/cosmos.js`.
- Produces:
  - Expected entries gain `linkKey: string` ("" for hand-typed), `link: object | null`,
    `currency: "GHS" | "USD"` (default "GHS"), `foreignMinor: number | null` (USD cents),
    `sitePaidOn: string` (default ""). Old entries without these read as the defaults.
  - Action `syncClientPayments(repo, input, now, deps) -> { created: number, updated: number }`.
  - Action `linkExpected(repo, { id, importedId, version }, now) -> { expected, deleted }`.
  - Every action is called as `fn(repo, input, now, deps)`; existing ones ignore `deps`.

- [ ] **Step 1: Write the failing tests** in `finance.test.js` (fake repo, fake source returning
      fixed `{ quotes, payments, invoices }`):
  - `"sync adds each unpaid client payment to Expected, pointed at no fund"`: one due stage →
    an entry with id `cp-stage-q1-balance`, `source`, `amountMinor 800_000`,
    `expectedDate "2026-11-29"`, `depositFundId ""`, `linkKey "stage:q1:balance"`,
    `status "expected"`; result `{ created: 1, updated: 0 }`.
  - `"sync twice adds nothing the second time"`: second result `{ created: 0, updated: 0 }` and
    the ledger version is unchanged (no write).
  - `"two syncs at once add one entry"`: `Promise.allSettled` of two syncs → one `cp-` entry.
  - `"sync doesn't import a stage already paid"`.
  - `"sync marks a linked entry paid on the site"`: payment appears → `sitePaidOn "2026-12-02"`,
    status still `expected`, `updated: 1`.
  - `"sync fills the date when a later stage falls due, but keeps a date she set"`.
  - `"sync cancels the entries of a cancelled quote"`, but not one already received.
  - `"sync imports a USD stage with no cedi amount"`: `currency "USD"`, `foreignMinor 50_000`,
    `amountMinor 0`.
  - `"sync never recreates an entry she linked or removed"`: after `linkExpected`, sync creates
    nothing (it matches on `linkKey`, not only id).
  - `"linkExpected moves the link onto her entry and removes the imported one"`: her entry keeps
    `depositFundId`, `expectedDate`, `note`, takes `amountMinor`, `linkKey`, `link`,
    `sitePaidOn`; the imported id is gone; one write.
  - `"linkExpected refuses a linked, received or cancelled entry on either side"` (409).
  - `"undo after confirm keeps the link and the site payment"`: receive then
    `unreceiveExpected` → `linkKey` and `sitePaidOn` unchanged.
  - `"saveExpected keeps the link fields"`: editing an imported entry's fund and date doesn't drop
    `linkKey`; `linkKey`, `link`, `sitePaidOn` in the input are ignored (server-owned).
  - `"parseExpected allows 0 cedis only on a USD entry"` (a GHS entry still needs a positive
    amount).
  - Handler test: `"finance handler passes the client payments source to actions"`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run api/finance`
Expected: FAIL, `Unknown action: syncClientPayments` and missing fields.

- [ ] **Step 3: Implement**
  - `syncClientPayments`: read the ledger with `repo.read()` (no client version check: the
    write contains only values derived from the site), build creates and replaces, write once with
    the read version only when there is something to write. On `STALE`, retry the whole sync once.
    A create whose id already exists (an overlapping sync) counts as success.
  - `linkExpected`: `readForWrite`, both entries `status === "expected"`, hers `linkKey === ""`,
    the other `linkKey !== ""`; one write `{ replace: [hers], remove: [importedId] }`.
  - `saveExpected`: copy `linkKey`, `link`, `currency`, `foreignMinor`, `sitePaidOn` from the
    existing record; new hand-typed entries get the defaults.
  - `index.js`: `deps.clientPayments = () => (source ??= createCosmosClientPaymentsSource(getDatabase()))`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run api/finance api/shared/finance`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/shared/finance/model.js api/finance/actions.js api/finance/index.js api/finance/finance.test.js
git commit -m "feat(OC-0): sync client payments into Expected and link hand-typed entries"
```

### Task 3: Client types, API and plan maths

**Files:**

- Modify: `src/types/finance.ts`, `src/services/api/finance.ts`
- Modify: `src/utils/finance/plan.ts`
- Test: `src/utils/finance/plan.test.ts`

**Interfaces:**

- Consumes: Task 2's fields and actions.
- Produces:
  - `ExpectedIncome` gains `linkKey: string`, `link: ExpectedLink | null`, `currency: "GHS" |
"USD"`, `foreignMinor: number | null`, `sitePaidOn: string` (all optional on read, defaulted
    by `withExpectedDefaults(e: ExpectedIncome): ExpectedIncome` in `useFinance`).
  - `financeApi.syncClientPayments(): Promise<{ created: number; updated: number }>` and
    `financeApi.linkExpected(id: string, importedId: string, version)`.
  - `rentStatus` treats an entry with `sitePaidOn !== ""` as not late.

- [ ] **Step 1: Write the failing tests** in `plan.test.ts`:
  - `"money paid on the site but not yet confirmed is not late"`: expected date passed,
    `sitePaidOn` set → `late` is empty and `atRisk` false when it covers rent.
  - `"a USD entry with no cedi amount counts nothing"`.
  - `"an imported entry pointed at no fund doesn't count toward rent beside her own"` (Review
    Focus 2): her GH₵ 8,000 entry pointed at rent plus the imported GH₵ 8,000 at no fund →
    `countedExpectedMinor 800_000`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/utils/finance/plan.test.ts`
Expected: FAIL on the first test (late includes the paid entry).

- [ ] **Step 3: Implement** the `late` filter change and the types/API additions.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run src/utils/finance && npm run type-check`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/types/finance.ts src/services/api/finance.ts src/utils/finance/plan.ts src/utils/finance/plan.test.ts
git commit -m "feat(OC-0): client payment fields and paid-on-site handling in the plan"
```

### Task 4: Expected view and automatic sync (UI)

**Files:**

- Modify: `src/components/AdminDashboard/tabs/Finance/useFinance.ts`
- Modify: `src/components/AdminDashboard/tabs/Finance/ExpectedView.tsx`
- Test: `src/components/AdminDashboard/tabs/Finance/FinanceTab.test.tsx`,
  `src/components/AdminDashboard/tabs/Finance/useFinance.test.ts`

**Interfaces:**

- Consumes: Task 3's API and fields.
- Produces: `FinanceState.clientSyncError: string | null`.

- [ ] **Step 1: Write the failing tests:**
  - `useFinance`: `"syncs client payments after loading and reloads when something changed"`;
    `"doesn't reload when nothing changed"`; `"a failed sync keeps the ledger and sets
clientSyncError"` with the text "Couldn't check your quotes and invoices for client payments.
    Try Refresh." (Review Focus 3); sync runs once per load, never in a loop.
  - `ExpectedView`:
    - an imported entry shows "From Q-2026-0003" (or the invoice number) under its source;
    - a paid-on-site cedi entry pointed at a fund shows **Paid. Confirm received**, and one press
      sends `receiveExpected({ id, amountMinor, date: sitePaidOn, depositFundId })`, then
      announces "Recorded West Africa Wander · Q-2026-0003 Balance as received";
    - a paid-on-site entry with no fund, or USD, opens the receive form filled with the date;
    - a USD entry shows "US$ 500.00. Add the cedi amount to count it." and its Edit form's
      amount field is labelled "Amount in cedis (GH₵)";
    - a hand-typed entry has **Same as…** (a select of imported entries still expected) and
      **Link**, which calls `linkExpected` and announces "Linked to Q-2026-0003";
    - an imported entry has no **Same as…**.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/components/AdminDashboard/tabs/Finance`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement.** Sync in `reload` after a successful `list`; on `created + updated >
0` read `list` once more. The error shows as a muted notice above the Expected list and the
      Plan's rent card, not as the red `ErrorBanner` (the ledger is fine). Buttons use the existing
      `Button`; the new select uses `Select`; 44px targets.

- [ ] **Step 4: Run to verify they pass, then the full gate**

Run: `npx vitest run src/components/AdminDashboard/tabs/Finance && npm run type-check && npm run lint && npm run format:check && npm test && npm run build`
Expected: all pass.

- [ ] **Step 5: Visual check.** Expected and Plan with the API stubbed (one imported due stage,
      one paid-on-site, one USD, one hand-typed), at 390 and 1280, light and dark. No horizontal
      scroll at 390.

- [ ] **Step 6: Commit, then pre-PR gate and PR 2a**

```bash
git add src/components/AdminDashboard/tabs/Finance
git commit -m "feat(OC-0): client payments appear in Expected with Confirm received and linking"
```

Update `docs/superpowers/specs/2026-12-06-finance-planner-design.md` with a "Decided while
building PR 2" section listing decisions 1–8, in the same commit series.

---

## PR 2b: the suggested split and rent rollover

### Task 5: Suggested split for client money not pointed at a fund

**Files:**

- Modify: `api/shared/finance/model.js` (profile `clientEmergencySharePct`; receive `splits`)
- Modify: `api/finance/actions.js` (`receiveExpected` with `splits`)
- Modify: `src/utils/finance/plan.ts` (`suggestClientSplit`)
- Modify: `src/components/AdminDashboard/tabs/Finance/ExpectedView.tsx` (receive form),
  `ProfileForm.tsx` (More settings)
- Tests: `api/finance/finance.test.js`, `src/utils/finance/plan.test.ts`,
  `FinanceTab.test.tsx`, `PlanView.test.tsx`

**Interfaces:**

- Produces:
  - Profile `clientEmergencySharePct: number` (0–100, default 50 when absent).
  - `receiveExpected` input `splits?: { fundId: string; amountMinor: number }[]` (at most 5,
    distinct funds, each positive, sum ≤ `amountMinor`); with `splits`, `depositFundId` must be
    "". Deposit ids `rcvd-<entryId>-<n>`; the rest stays as cash.
  - `suggestClientSplit(data: FinanceData, profile: Profile, amountMinor: number, today: string)
-> { fundId: string; label: string; amountMinor: number }[]`, in the order rent, Emergency
    fund, short-term pot, long-term pot, dropping zero lines.

- [ ] **Step 1: Write the failing tests:**
  - `suggestClientSplit`:
    - `"fills rent first"`: rent still needs GH₵ 2,800, amount GH₵ 5,000 → rent 280_000 first;
    - `"sends the emergency share of the rest, only up to its target"`: rest 220_000, share 50%,
      emergency gap 50_000 → emergency 50_000, investing gets 170_000;
    - `"splits investing by the short-term share"`: 50% → 85_000 / 85_000; odd pesewa to
      long-term;
    - `"leaves out a pot with no fund"`;
    - `"adds up to the amount or less"` for a table of amounts.
  - Server: `"receive with splits deposits into each fund in one batch"`;
    `"refuses splits over the amount"` (400, "The split adds up to more than what arrived.",
    Review Focus 5); `"refuses splits with a depositFundId"`; `"undo removes every split
deposit"`; `"profile stores clientEmergencySharePct 0–100"`.
  - UI: receiving an entry with no fund, with a profile, shows "Suggested split" with one money
    field per line and "Kept as cash: GH₵ …"; editing a line updates the cash line; a total
    over the amount shows "The split adds up to more than what arrived." and doesn't send.
    More settings has "Client money: share to the Emergency fund (%)" with the hint "Client
    money not pointed at a fund fills rent first, then this share goes to the Emergency fund
    until it's full, and the rest to investing."

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run api/finance src/utils/finance src/components/AdminDashboard/tabs/Finance`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement.** Rent's share uses `rentStatus(...).stillNeededMinor` (0 when the
      rent goal needs setup). The emergency gap is the plan's existing emergency target minus the
      Emergency fund balance. The form recomputes the suggestion when the amount changes, until she
      edits a line.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run api/finance src/utils/finance src/components/AdminDashboard/tabs/Finance`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api src/utils/finance src/components/AdminDashboard/tabs/Finance
git commit -m "feat(OC-0): suggest a split for client money not pointed at a fund"
```

### Task 6: Record rent paid and roll the renewal over

**Files:**

- Modify: `api/finance/actions.js` (`payRent`), `src/services/api/finance.ts`
- Modify: `src/components/AdminDashboard/tabs/Finance/PlanView.tsx` (rent card)
- Tests: `api/finance/finance.test.js`, `PlanView.test.tsx`

**Interfaces:**

- Produces: action `payRent(repo, { amountMinor, date, nextTargetMinor, version,
expectedUpdatedAt }, now) -> { txn, fund }`; `financeApi.payRent(input, version)`.
  `expectedUpdatedAt` is the rent fund's.

- [ ] **Step 1: Write the failing tests:**
  - Server: `"payRent spends from the rent fund and moves the renewal a year ahead"`:
    fund `targetDate "2027-01-29"`, target 1_080_000, balance 1_080_000 → `fund_spend` of
    1_080_000, category "Rent", `targetDate "2028-01-29"`, `targetMinor` = `nextTargetMinor`;
    one write. `"29 Feb rolls to 28 Feb"`. `"refuses more than the fund holds"` (409, the
    existing "Rent fund only holds GH₵ …" message). `"refuses with no rent fund in Plan
settings"` (409). `"refuses a rent fund changed since the form opened"` (409).
  - UI: the rent card has **Record rent paid**; its form has "Paid from the Rent fund (GH₵)"
    (default the smaller of target and balance), "Paid on" (default the renewal date if passed,
    else today) and "Next year's rent (GH₵)" (default the target) with the hint "Rent can rise.
    Check the new amount."; saving announces "Rent recorded. Next renewal 29 Jan 2028.". When
    the renewal date has passed, the card leads with "Rent was due on 29 Jan 2027. Record it as
    paid." in place of PR 1's "set the next date" prompt.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run api/finance src/components/AdminDashboard/tabs/Finance/PlanView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** with `M.checkTxnAgainstLedger` for the spend, `checkUnchanged` on the
      fund, and one `repo.write({ create: [txn], replace: [fund] }, version)`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run api/finance src/components/AdminDashboard/tabs/Finance`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/finance src/services/api/finance.ts src/components/AdminDashboard/tabs/Finance
git commit -m "feat(OC-0): record rent paid and roll the renewal to next year"
```

### Task 7: Docs, full gate and PR 2b

- [ ] **Step 1:** Add decisions 9–10 to the spec's "Decided while building PR 2" section.
- [ ] **Step 2:** Run `npm run type-check && npm run lint && npm run format:check && npm test && npm run build`. Expected: all pass.
- [ ] **Step 3:** Visual check of the receive form with a split and the rent card's Record rent
      paid form, 390 and 1280, light and dark.
- [ ] **Step 4:** Commit `docs(OC-0): record the PR 2b decisions`, then the pre-PR gate and PR 2b.
