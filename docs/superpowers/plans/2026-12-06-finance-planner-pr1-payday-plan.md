# Finance planner, PR 1: the payday plan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new "Plan" view, first in the Finance tab, that splits each salary into rent top-up,
transport, upkeep, savings and two investment pots, and tracks the rent renewal with warnings.

**Architecture:**

- **Server:** stores two new record kinds in the existing `finance` container, under the existing
  version guard:
  - a single `profile` (salary history, payday, the plan's settings, which funds are which);
  - one `plan` per month that holds the owner's changes to that month's lines.
- **Client:** all the sums are pure functions in `src/utils/finance/plan.ts`, worked out from
  the ledger, as the existing Overview does.
- **The view** is designed for 390px first.

**Tech Stack:** React 19 + TS, Tailwind with the project's tokens, Vitest + Testing Library,
Azure Functions (CommonJS), Cosmos `personal` database.

**Spec:** `docs/superpowers/specs/2026-12-06-finance-planner-design.md`

## The four PRs

1. **This plan.** Salary profile, rent goal, payday plan, Plan view. Expected income already in
   the Expected list and pointed at the rent fund counts toward rent.
2. **Client payments.**
   - Quote stages and standalone invoices are imported into Expected, with a "Confirm received"
     step.
   - A suggested split for client money not pointed at a fund.
   - The rent goal rolls over after renewal.
3. **Cedi rates and the payday brief.**
   - Daily cached rates, shown in a chart.
   - The Gemini brief, with search grounding.
   - The licensed-institution list.
   - A monthly cap, `FINANCE_AI`, and the payday step in the daily workflow.
4. **Phone redesign** of the other Finance views.

Each later PR gets its own detailed plan once the one before it merges.

## Global Constraints

- Ghana cedis only, stored as integer pesewas; display with the existing `cedis()` in
  `tabs/Finance/ui.tsx`.
- Balances are never stored; they come from transactions (`fundBalances`).
- Every write sends `version`, and replacing edits send `expectedUpdatedAt`, as the existing
  actions do.
- Payday split order, verbatim from the spec:
  1. rent top-up;
  2. transport;
  3. upkeep (living costs);
  4. savings (emergency fund and goals);
  5. investments, split between a short-term pot and a long-term pot.
- Savings: "20% of salary each payday until the emergency fund holds 3 months of living costs
  (rent share, transport and upkeep), then that 20% goes to investing. Both figures editable in
  settings."
- Transport and upkeep "are the average of her recorded spending in those categories over recent
  months. Until about two months of records exist, they start from a rough figure she gives once."
- Rent: GH₵ 10,800 a year, renewing in February. This is the owner's data, entered in the app,
  not hard-coded.
- "A late payment never leaves a goal silently short": expected money counts only up to its
  expected date.
- Design tokens only, WCAG 2.2 AA, 44px targets, checked at 390, 768, 1280 and 1440 in light and
  dark. Admin only (the existing `/api/finance*` rule).
- Commits `type(OC-0): …`, with no AI attribution and no `--no-verify`.

## Decisions this plan makes (builder's calls, for the owner's review)

1. **Profile defaults:**
   - savings share 20%;
   - emergency target 3 months;
   - short-term share of investments 50%;
   - the transport category is named "Transport";
   - upkeep is every other expense category.
2. **The averages** use the last 3 complete months that have at least one expense. With fewer
   than 2 such months, the starting figures from the profile are used.
3. **"Monthly living costs"** for the emergency target = rent target ÷ 12 + transport + upkeep.
4. **Savings that month** = min(savings share × salary, what the emergency funds still need to
   reach target). Once the target is met, savings is 0 and that money goes to investing.
5. **Paydays left before rent renews** = paydays on or after today and strictly before the
   rent fund's `targetDate`. A month shorter than the payday uses its last day. The rent top-up
   per payday = ceil(still needed ÷ paydays left), in whole cedis.
6. **Rent "still needed"** = target − rent fund balance − expected income pointed at the rent
   fund (status `expected`) with an expected date on or before the renewal.
   - Expected income whose date has passed unpaid **still counts** (the spec's builder's call:
     West Africa Wander's balance, due since 29 Nov, counts), but it is listed as "late", rent is
     marked at risk, and the card shows what each payday would need without it
     (`perPaydayWithoutLateMinor`). That is how a late payment is never silently short.
   - Expected income with no date is not counted (spec builder's call).
7. **When the salary doesn't cover the lines,** later lines shrink in reverse order (investments,
   then savings, then upkeep, then transport) and a shortfall is shown. Rent is never cut
   silently: if rent alone exceeds the salary, the plan shows the gap.
8. **An owner change** to a line for a month is kept in that month's `plan` record, and the lines
   after it share what's left.

## Review Focus

- **No profile yet** (first visit): the view shows a short setup form, never a blank or broken
  plan. Test in Task 4.
- **No rent fund, or one with no target date:** the rent card asks her to set the target and
  date, and the plan has no rent line rather than NaN. Test in Task 3.
- **Renewal today or already past, with paydays left 0:** the whole remaining amount shows as
  due now, marked at risk, with no division by zero. Test in Task 3.
- **Salary changes mid-year:** a month uses the latest salary entry whose `from` is on or before
  that month, so earlier months keep their own salary. Test in Task 3.
- **A month with no spending records but older months with records:** months with no expenses
  are skipped in the average, not counted as 0. Test in Task 3.

---

### Task 1: Server — the profile and monthly plan records

**Files:**

- Modify: `api/shared/finance/model.js` (add `parseProfile`, `parsePlanMonth`; export)
- Modify: `api/finance/actions.js` (`byKind` gains `profile` and `plans`; new `saveProfile`,
  `savePlanMonth`)
- Modify: `api/finance/index.js` only if actions are listed there
- Test: `api/finance/finance.test.js`

**Interfaces:**

- Produces records:
  - `profile`:
    - `{ kind: "profile", id: "profile", salaries: [{ from: "YYYY-MM", amountMinor }]` (1–60
      entries, sorted by `from`, unique `from`), `payday` (int 1–31),
    - `savingsSharePct` (int 0–100), `emergencyMonths` (int 0–24), `shortTermSharePct`
      (int 0–100),
    - `startTransportMinor`, `startUpkeepMinor`, `transportCategory` (text ≤ 40, default
      "Transport"),
    - `rentFundId`, `shortTermFundId`, `longTermFundId` (fund ids or "") `}`.
  - `plan`: `{ kind: "plan", id: "plan-YYYY-MM", month: "YYYY-MM", overrides: { rentMinor?,
transportMinor?, upkeepMinor?, savingsMinor? } }`. Each override is a minor amount, or
    absent.
- Produces actions:
  - `saveProfile(input + version + expectedUpdatedAt?)` → `{ profile }`
  - `savePlanMonth({ month, overrides } + version)` → `{ plan }`
  - `list` → adds `profile: Profile | null` and `plans: PlanMonth[]`.

- [ ] **Step 1: Write the failing tests** in `api/finance/finance.test.js`, in a new
      `describe("payday plan records")`:
  - `"saves the profile once and replaces it on the next save"`:
    - saving `{ salaries: [{ from: "2026-12", amountMinor: 600000 }], payday: 25,
savingsSharePct: 20, emergencyMonths: 3, shortTermSharePct: 50, startTransportMinor: 40000,
startUpkeepMinor: 150000, transportCategory: "Transport", rentFundId: <rent fund id>,
shortTermFundId: "", longTermFundId: "" }` returns `profile.id === "profile"`;
    - `list` returns it as `profile`;
    - a second save with `expectedUpdatedAt` replaces it, and `list().profile.payday` is the new
      value.
  - `"refuses a profile with a fund id that isn't a fund"` → 400.
  - `"refuses bad salaries"`: an empty list, a duplicate `from`, `amountMinor` 0, a `from` that
    isn't YYYY-MM → each 400.
  - `"refuses payday 0 or 32 and a share above 100"` → 400.
  - `"keeps one plan per month and replaces its overrides"`: `savePlanMonth({ month: "2026-12",
overrides: { transportMinor: 50000 } })`, then again with `{ upkeepMinor: 120000 }` →
    `list().plans` has one record for 2026-12 with only `upkeepMinor`.
  - `"refuses an override that isn't one of the four lines"` → 400.
  - `"a stale version is refused"` for both actions → 409.
- [ ] **Step 2: Run them; they fail** —
      `npx vitest run api/finance/finance.test.js -t "payday plan records"`. Expected: FAIL (unknown
      action).
- [ ] **Step 3: Implement** `parseProfile(input, funds)` and `parsePlanMonth(input)` in
      `model.js`, with the existing helpers (`minor`, `month`, `text`, `id`, `invalid`). Then add
      `saveProfile` and `savePlanMonth` to `actions.js`:
  - fixed ids, create or replace;
  - `checkUnchanged` on replace;
  - `byKind` adds `profile` (single) and `plans`.
- [ ] **Step 4: Run them; they pass,** plus the whole file:
      `npx vitest run api/finance api/shared/finance`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(OC-0): finance profile and monthly plan records`.

### Task 2: Client types, API client and state

**Files:**

- Modify: `src/types/finance.ts` (`Profile`, `PlanMonth`, `PlanOverrides`, `ProfileInput`;
  `FinanceData` gains `profile: Profile | null; plans: PlanMonth[]`)
- Modify: `src/services/api/finance.ts` (`saveProfile`, `savePlanMonth`)
- Modify: `src/components/AdminDashboard/tabs/Finance/useFinance.ts` (`EMPTY` gains
  `profile: null, plans: []`)
- Test: `src/services/api/finance.test.ts` (exists? if not, create) — the two calls post the
  right action and body.

**Interfaces:**

- Consumes: Task 1's record shapes.
- Produces: `financeApi.saveProfile(p: ProfileInput, version)` → `{ profile: Profile }`;
  `financeApi.savePlanMonth({ month, overrides }, version)` → `{ plan: PlanMonth }`.

- [ ] **Step 1: Failing test** — `"posts saveProfile and savePlanMonth with the version"`,
      asserting the fetch body `{ action: "saveProfile", …, version: "v1" }`.
- [ ] **Step 2: Run; it fails.**
- [ ] **Step 3: Implement** the types and calls. Existing fixtures that build `FinanceData` get
      `profile: null, plans: []`.
- [ ] **Step 4: Run** `npx vitest run src/services/api src/components/AdminDashboard/tabs/Finance`
      and `npm run type-check`. Expected: PASS, clean.
- [ ] **Step 5: Commit** — `feat(OC-0): finance client knows the profile and monthly plans`.

### Task 3: The plan maths

**Files:**

- Create: `src/utils/finance/plan.ts`
- Test: `src/utils/finance/plan.test.ts`

**Interfaces:**

- Consumes: `FinanceData`, `Profile`, `PlanMonth`; `fundBalances`, `addMonths`, `monthOf` from
  `ledger.ts`.
- Produces:
  - `salaryFor(profile: Profile, month: string): number`
  - `paydayOn(profile: Profile, month: string): string` → "YYYY-MM-DD" (clamped to the month's
    last day)
  - `livingAverages(txns: Txn[], profile: Profile, month: string): { transportMinor: number;
upkeepMinor: number; basedOnMonths: number }`
  - `rentStatus(data: FinanceData, profile: Profile, today: string): RentStatus | null`. It is
    null when `rentFundId` is unset. `RentStatus = { fundId; targetMinor; renewsOn: string |
null; balanceMinor; countedExpectedMinor; late: ExpectedIncome[]; stillNeededMinor;
paydaysLeft; perPaydayMinor; perPaydayWithoutLateMinor; atRisk: boolean; needsSetup:
boolean }`.
  - `paydayPlan(data: FinanceData, profile: Profile, month: string, today: string): PaydayPlan`,
    where `PaydayPlan = { salaryMinor; lines: PlanLine[]; shortfallMinor; rent: RentStatus |
null }` and `PlanLine = { key: "rent" | "transport" | "upkeep" | "savings" | "shortTerm" |
"longTerm"; label: string; amountMinor: number; suggestedMinor: number; overridden: boolean;
fundId: string }`.

- [ ] **Step 1: Failing tests** in `plan.test.ts`. The fixture:
  - a rent fund with target 1,080,000 and `targetDate` "2027-02-01";
  - an emergency fund;
  - profile payday 25, salary 600,000 from "2026-12".

  Tests:
  - `"salaryFor uses the latest entry on or before the month"`: salaries 2026-06 → 500,000 and
    2026-12 → 600,000. Then 2026-11 → 500,000, 2026-12 → 600,000, 2027-03 → 600,000.
  - `"paydayOn clamps to the month's last day"`: payday 31 in 2027-02 → "2027-02-28".
  - `"averages skip months with no expenses and fall back to the starting figures"`:
    - Transport expenses of 30,000 in 2026-09 and 50,000 in 2026-11, nothing in 2026-10, and
      upkeep 100,000 and 140,000 in those two months. For month 2026-12 →
      `{ transportMinor: 40000, upkeepMinor: 120000, basedOnMonths: 2 }`.
    - With only one month of records →
      `{ transportMinor: startTransportMinor, upkeepMinor: startUpkeepMinor, basedOnMonths: 1 }`.
  - `"rent: the West Africa Wander example"`:
    - Rent fund balance 0, and expected income 800,000 pointed at it, due "2026-12-20".
    - Today "2026-12-06" → `stillNeededMinor: 280000, paydaysLeft: 2, perPaydayMinor: 140000,
atRisk: false`.
  - `"rent: a late expected payment still counts but puts rent at risk"`:
    - Same as above with today "2026-12-21" → `countedExpectedMinor: 800000`, `late` has the
      one entry, `stillNeededMinor: 280000`, `paydaysLeft: 2` (25 Dec, 25 Jan),
      `perPaydayMinor: 140000`, `perPaydayWithoutLateMinor: 540000`, `atRisk: true`.
    - `atRisk` = late is non-empty, or `perPaydayMinor` > salary − transport − upkeep.
  - `"rent: renewal past or today with money still needed"`: today "2027-02-01" →
    `paydaysLeft: 0`, `perPaydayMinor === stillNeededMinor`, `atRisk: true`.
  - `"rent: no rent fund or no target date asks for setup"`: `rentFundId` "" → null; a fund with
    `targetDate` "" → `needsSetup: true`, and `paydayPlan` has no rent line.
  - `"paydayPlan splits in order"`:
    - Salary 600,000; rent 140,000; transport 40,000; upkeep 120,000.
    - Savings = 20% = 120,000. The emergency target is 3 × (90,000 + 40,000 + 120,000) = 750,000,
      and the balance is 0, so the full 120,000 is saved.
    - That leaves 180,000 for investments → shortTerm 90,000 and longTerm 90,000.
    - `shortfallMinor` 0. The line keys are in the order rent, transport, upkeep, savings,
      shortTerm, longTerm.
  - `"savings stops at the emergency target and the rest goes to investing"`: emergency balance
    700,000 → savings 50,000; investments 250,000.
  - `"an owner override is kept and later lines share what's left"`: override `upkeepMinor`
    200,000 → upkeep 200,000 with `overridden: true`, savings 120,000, investments 100,000.
  - `"a salary too small shrinks investments, then savings, and shows the shortfall"`: salary
    250,000 → investments 0, savings 0, upkeep 70,000, `shortfallMinor` 50,000.

- [ ] **Step 2: Run; they fail** — `npx vitest run src/utils/finance/plan.test.ts`.
- [ ] **Step 3: Implement `plan.ts`** to the signatures above and the decisions list (2–8).
      Amounts are whole pesewas, and the rent top-up is rounded up to a whole cedi.
- [ ] **Step 4: Run; they pass,** plus `npx vitest run src/utils/finance`.
- [ ] **Step 5: Commit** — `feat(OC-0): payday plan maths (salary split, rent goal, averages)`.

### Task 4: The Plan view

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/PlanView.tsx`
- Create: `src/components/AdminDashboard/tabs/Finance/ProfileForm.tsx`
- Modify: `src/components/AdminDashboard/tabs/Finance/FinanceTab.tsx` (`VIEWS` starts with
  `{ key: "plan", label: "Plan" }`; the default view is "plan")
- Test: `src/components/AdminDashboard/tabs/Finance/PlanView.test.tsx`

**Interfaces:**

- Consumes: `FinanceState` from `useFinance`, `paydayPlan` and `rentStatus` from Task 3, and
  `financeApi.saveProfile` / `savePlanMonth` from Task 2.

**Layout at 390px, top to bottom (larger screens put the rent card beside the plan):**

1. "Payday · 25 Dec" heading, with the salary.
2. The plan lines as a list: label, amount, and "Change" (it opens an inline amount field with
   Save and Back to suggested). The two investment pots sit under one "Invest" subheading.
3. A shortfall alert when there is one.
4. A rent card:
   - target, renewal date, saved so far, expected (counted) and late;
   - the "GH₵ X from each of the next N paydays" line;
   - a progress bar;
   - an at-risk message in the failed tone with the reason.
5. A "Plan settings" button that opens `ProfileForm`.

**Rules:**

- With no profile, the view shows `ProfileForm` as "Set up your payday plan".
- A line based on fewer than 2 months of records is labelled "(starting figure)".
- Results are announced through `state.announce`.
- Focus returns to the line's Change button after Save or Back.

- [ ] **Step 1: Failing tests** in `PlanView.test.tsx`, using the existing FinanceTab test
      helpers (mock `financeApi`):
  - `"asks to set up the plan when there is no profile"`: heading "Set up your payday plan";
    saving posts `saveProfile`.
  - `"shows the split and the rent top-up per payday"`: with the Task 3 fixture, the list shows
    Rent top-up GH₵ 1,400.00, Transport GH₵ 400.00, Upkeep GH₵ 1,200.00, Savings GH₵ 1,200.00,
    Short-term GH₵ 900.00 and Long-term GH₵ 900.00. The rent card reads "GH₵ 1,400.00 from each
    of the next 2 paydays".
  - `"warns when an expected payment is late"`: an alert names the source, says "Rent is at
    risk", and gives "GH₵ 5,400.00 from each payday if it doesn't come".
  - `"changing a line saves that month's override, and Back to suggested clears it"`: posts
    `savePlanMonth` with `{ month: "2026-12", overrides: { upkeepMinor: 200000 } }`, then with
    `{}`; focus returns to the Change button.
  - `"Plan is the first view and opens by default"`.
- [ ] **Step 2: Run; they fail.**
- [ ] **Step 3: Implement** `PlanView` and `ProfileForm`:
  - **ProfileForm fields:** salary and "from" month (adding a new entry when the salary
    changes), payday, the rent, short-term and long-term fund selects (from the existing funds;
    rent defaults to the only `rent` fund), starting transport and upkeep, the transport category,
    savings %, emergency months and short-term %.
  - **Components:** reuse the existing `tabs/Finance/ui.tsx` components (fields, buttons,
    `cedis`).
- [ ] **Step 4: Run; they pass.** Then run `npm run type-check`, `npm run lint` and
      `npx vitest run src/components/AdminDashboard/tabs/Finance`.
- [ ] **Step 5: Visual check:**
  - Dev server with the API stubbed.
  - Screenshots at 390, 768, 1280 and 1440 in light and dark.
  - No horizontal scroll at 390; every control at least 44px; tab through once.
- [ ] **Step 6: Commit** — `feat(OC-0): Plan view with the payday split and the rent goal`.

### Task 5: Docs and the full gate

**Files:** `CLAUDE.md` (no new env vars in PR 1, so no change unless one was added); the spec's
"Decided while building" section if any ruling was made.

- [ ] Full verification: `npm run type-check && npm run lint && npm run format:check && npm test
&& npm run build`.
- [ ] Pre-PR gate lanes (code, security, accessibility, UI, tests). Fix every Critical and
      Important finding. Write the PR body.
