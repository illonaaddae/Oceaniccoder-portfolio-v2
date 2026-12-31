# Monthly money plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A versioned money plan of fixed monthly pots that drives the Finance tab's payday split. A new Plan view adds pot cards, a payday checklist, a new-salary calculator and a gig-money calculator.

**Architecture:**

- New ledger kind `moneyplan` in the private finance container. It is validated in `api/shared/finance/model.js` and saved by `api/finance/actions.js`.
- A pure engine in `src/utils/finance/moneyPlan.ts`.
- `paydayPlan` (in both copies) builds its lines from the active plan's pots.
- A new `PlanView` with three drawers.

**Tech Stack:** React 19, TS, Vitest, Azure Functions (CommonJS), Cosmos.

**Spec:** `docs/superpowers/specs/2026-12-31-monthly-money-plan-design.md`

## Global Constraints

- **Money:**
  - Money is whole pesewas (`*Minor` integers). No floats are stored.
  - Display uses the existing cedis helpers, and cedis always come first.
- **Made-up figures only** in tests, fixtures, docs and screenshots. The repo is public.
- **Server and client copies:**
  - `api/shared/finance/plan.js` must stay a line-for-line copy of `paydayPlan`/`rentStatus` in `src/utils/finance/plan.ts`. Every case in `plan.test.ts` is checked both ways.
  - The engine functions the server needs live in `api/shared/finance/moneyPlan.js`, a copy of the ones in `moneyPlan.ts` with a parity test.
- **UI:**
  - Reuse `ov-panel`, `rd-btn`, `CustomSelect`, the Finance side drawers and `fin-*` classes.
  - Tokens only, no raw hex. Toasts at the top.
  - Figures without commentary.
  - WCAG 2.2 AA: labels on every input, 44px targets, visible focus, and `aria-live` for save status.
  - Light and dark themes; 390, 768, 1280 and 1440 wide.
- **Conflicts:** writes go through `readForWrite` and the version etag like the other finance actions. Use `expectedUpdatedAt` and `expectNew` as `saveBudget` does.
- **Code:** no `any`. Conventional commits `feat(OC-0): …`. No AI attribution.

## Review Focus

1. If pots don't add up to the salary, the server refuses with 400 and a clear message. The drawer blocks Save and shows how much is left to place.
2. When the emergency fund is already at its target, payday sends the emergency pot's money to the invest pot. With no invest pot, it stays in emergency.
3. A month before the plan's `startsOn` still uses the old percentage plan, exactly as before. All existing plan tests stay green.
4. If the raise preview's new salary is lower than the old, no pot is cut. It shows the gap.
5. A gig smaller than the emergency gap all goes to emergency. With no emergency or invest fund, nothing is lost: the money left over shows as "for you".

---

### Task 1: The `moneyplan` record, end to end through the API

**Files:**

- Modify: `src/types/finance.ts`
  - Add `PotRole`, `PotLocation`, `MoneyPot` and `MoneyPlan`, as in the spec.
  - Add `moneyPlans: MoneyPlan[]` to `FinanceData`.
- Modify: `api/shared/finance/model.js`
  - Add `parseMoneyPlan(input)`, exported. Model it on `parseBudget`.
- Modify: `api/finance/actions.js`
  - Add `saveMoneyPlan` and `deleteMoneyPlan`.
  - `byKind` groups `moneyplan` into `moneyPlans`, so `list` returns them.
  - Export both actions.
- Modify: `src/services/api/finance.ts`
  - Add `saveMoneyPlan(plan: MoneyPlanInput, version)` and `deleteMoneyPlan(id, version)`.
- Modify: `src/components/AdminDashboard/tabs/Finance/useFinance.ts`
  - Expose `saveMoneyPlan` and `deleteMoneyPlan` mutations, following how `savePlanMonth` is wired.
- Modify: every test fixture that builds a `FinanceData` literal, adding `moneyPlans: []` (grep `budgets: \[\]`).
- Test: `api/finance/finance.test.js`

**Validation for `parseMoneyPlan`:**

- `startsOn` is a month. `salaryMinor` is a whole number above 0.
- There are 1 to 30 pots.
- Each pot:
  - `id` is a slug `/^[a-z0-9-]{1,40}$/`, unique within the plan;
  - `name` is 1 to 60 characters;
  - `role` and `location` are one of the spec's values;
  - `monthlyMinor` and `targetMinor` are whole numbers, 0 or more;
  - `dueDate` is "" or ISO;
  - `everyMonths` is a whole number from 0 to 24;
  - `fundId` is "" or an id.
- The pots must add up to the salary exactly. Otherwise refuse with 400:
  `"The pots add up to GH₵X but the salary is GH₵Y."` Use the existing cedis formatter in model.js if there is one; otherwise a plain `toFixed(2)`.
- `raiseRule`: each percentage is a whole number from 0 to 100, and the three add up to 100. Default `{50,30,20}` when missing.
- `gigRule.investPct` is a whole number from 50 to 100. Default 50.
- The action refuses a `fundId` that doesn't exist with 400 (as `saveBudget` does). The id is `moneyplan-${startsOn}`.

- [ ] **Step 1: Write the failing tests in `api/finance/finance.test.js`. They cover:**
  - saving a valid plan;
  - a list that returns it;
  - saving the same month again replaces it;
  - `expectNew` with an existing plan answers 409;
  - a sum mismatch answers 400 and the message names both amounts;
  - an unknown fund answers 400;
  - a duplicate pot id answers 400;
  - percentages that don't add up to 100 answer 400;
  - `investPct` 40 answers 400;
  - deleting works.

  Use made-up figures, for example a salary of 5,000.00 = 500000 pesewas.

- [ ] **Step 2: Run** `npx vitest run api/finance/finance.test.js` and expect the new cases to fail.
- [ ] **Step 3: Implement** the types, the parser and the actions, then the service and hook methods.
- [ ] **Step 4: Run** `npm run type-check && npx vitest run api/finance src/components/AdminDashboard/tabs/Finance` and expect PASS.
- [ ] **Step 5: Commit** `feat(OC-0): money plan record in the finance API`

### Task 2: The engine (`src/utils/finance/moneyPlan.ts`)

**Interfaces:**

- **Consumes:**
  - the types from Task 1;
  - `fundBalances`, `addMonths` and `monthOf` from `./ledger`;
  - `rentStatus` and `paydayOn` from `./plan`.
- **Produces:**
  - `activeMoneyPlan(plans: MoneyPlan[], month: string): MoneyPlan | null`
  - `ROLE_LINE: Record<PotRole, PlanLineKey>`. The mapping:
    - rent → rent
    - emergency → savings
    - bills → bills
    - transport → transport
    - upkeep → upkeep
    - personal → upkeep
    - goal → setAside
    - invest → shortTerm
  - `planSummary(plan): { salaryMinor; savedMinor; costsMinor; unallocatedMinor }`
    - Saved is the rent, emergency, goal and invest pots.
    - Costs are the bills, transport, upkeep and personal pots.
  - `potStatus(pot, plan, data: FinanceData, today: string): { balanceMinor: number | null; nextDue: string | null; targetMinor: number; onTrack: boolean; shortMinor: number }`
  - `effectivePots(plan, data): MoneyPot[]` returns the pots after the emergency redirect: an emergency pot whose fund balance is at or past `targetMinor` (when the target is above 0) gives its monthly amount to the first invest pot.
  - `paydayChecklist(plan, data): { move: ChecklistItem[]; withdraw: ChecklistItem[]; leave: ChecklistItem[] }`
    - `ChecklistItem = { potId; name; location; amountMinor; fundId }`.
    - It uses `effectivePots` and skips zero amounts.
  - `raisePreview(plan, data, newSalaryMinor, yearlyRentRiseMinor): { pots: MoneyPot[]; steps: { label: string; amountMinor: number; potId: string }[]; gapMinor: number }`
  - `gigSplit(plan, data, amountMinor, investPct?: number): { emergencyMinor; investMinor; rentMinor; personalMinor; emergencyFundId; investFundId; rentFundId }`
  - `STARTER_POTS: MoneyPot[]`: the spec's nine pots with every amount 0, as the starting set for the plan drawer.

Algorithms are as in the spec's Engine section. Rounding:

- the rent step is `Math.round(rise / 12)`;
- percentage splits use `Math.floor`, and the remainder goes to savings;
- the living share is spread with `Math.floor`, and the remainder goes to the largest living pot;
- the gig split floors the invest share, and the odd pesewa goes to rent.

**`potStatus` details:**

- `nextDue`:
  - a rent pot uses the rent fund's `targetDate`;
  - otherwise use `dueDate` and, when `everyMonths > 0`, add `everyMonths` until it is today or later;
  - "" means null.
- `targetMinor`:
  - the pot's `targetMinor` when it is above 0;
  - for a goal with `everyMonths > 0`, `monthlyMinor × everyMonths`;
  - for rent, the fund's `targetMinor`.
- `onTrack`:
  - true when there is no target;
  - otherwise `balance + monthlyMinor × paydaysUntil(nextDue) >= target`, counting paydays with `paydayOn` per month in the range.
  - `shortMinor` is the difference, never below 0.

- [ ] **Step 1: Write `src/utils/finance/moneyPlan.test.ts`** with made-up data. Cover:
  - every function;
  - Review Focus items 2, 4 and 5;
  - the raise example: a 300.00 rise and no rent rise gives 150 savings, 90 living and 60 personal;
  - the gig example from the spec: 8,000 with emergency 1,000 short gives 1,000, 3,500, 1,750 and 1,750;
  - a sinking goal every 3 months that rolls its due date;
  - a summary with unallocated 0.
- [ ] **Step 2: Run it** and expect it to fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/utils/finance` and expect PASS.
- [ ] **Step 5: Commit** `feat(OC-0): money plan engine`

### Task 3: Payday runs on the plan

**Files:**

- Modify: `src/utils/finance/plan.ts` and `api/shared/finance/plan.js`.
- Create: `api/shared/finance/moneyPlan.js`, the CommonJS copy of `activeMoneyPlan`, `effectivePots` and `ROLE_LINE`.
- Test: `src/utils/finance/plan.test.ts`

**Steps inside `paydayPlan(data, profile, month, today)`:**

1. Look up `mp = activeMoneyPlan(data.moneyPlans ?? [], month)`.
2. If there is one:
   - `salaryMinor = mp.salaryMinor`.
   - Group `effectivePots(mp, data)` by `ROLE_LINE` into `PlanLine`s, in this order: rent, bills, transport, upkeep, savings, setAside, shortTerm. Labels: "Rent", "Bills and utilities", "Transport", "Upkeep", "Savings", "Set aside", "Investing".
   - `fundId` is the pots' fund when they all share one, else "".
   - Each line carries `pots: { potId, name, amountMinor, fundId }[]`. Add this optional field to `PlanLine`.
   - `PlanMonth` overrides still apply to rent, transport, upkeep and savings.
   - Add a `longTerm` line of 0 with `profile.longTermFundId`, so downstream code that looks it up keeps working.
   - No cutting loop: the pots already add up to the salary. `shortfallMinor` is 0. The rent at-risk logic stays as it is (`rentLineShortMinor`).
   - Emergency status is computed as today. Its `targetMinor` uses the emergency pot's `targetMinor` when that is above 0.
3. With no plan, the code path is unchanged.

`setAside` keeps `parts` built from goal pots that have funds (`SetAsidePart` with `wantedMinor = amountMinor`), so `suggestClientSplit` and `cashSplit` keep working. `suggestClientSplit` with an active plan returns `gigSplit` mapped to `SplitLine[]`: emergency, invest and rent funds, skipping lines with no fund or a 0 amount.

- [ ] **Step 1: Add failing cases to `plan.test.ts`.** Cover:
  - a plan's pots become lines with these sums;
  - the emergency redirect;
  - a month before `startsOn` gives the old result unchanged;
  - an override still applies;
  - the client split follows the gig rule.

  Each case runs through both copies, per the existing parity harness.

- [ ] **Step 2:** Run it and expect it to fail.
- [ ] **Step 3:** Implement in both copies.
- [ ] **Step 4: Run** `npx vitest run src/utils/finance api/shared/finance api/finance src/components/AdminDashboard/tabs/Finance` and expect PASS. All the old tests must stay green.
- [ ] **Step 5: Commit** `feat(OC-0): payday follows the monthly plan`

### Task 4: Plan view

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/Plan/PlanView.tsx`, with test `PlanView.test.tsx`.
- Modify: `FinanceTab.tsx` to add `{ key: "plan", label: "Plan" }` after Now and render `<PlanView state={state} />`.
- Modify: `finance.css`, adding `fin-plan-*` classes.

**What the view renders**, using `activeMoneyPlan` for the next payday month (`nextPaydayMonth`):

- **Header figures** from `planSummary`. "Without a job" is shown in the danger tone when it isn't 0.
- **A grid of pot cards.** Each card shows:
  - the name;
  - the monthly amount;
  - a location chip;
  - the balance when it has a fund;
  - the next due date;
  - a progress bar when it has a target;
  - "Short by X by <date>" when off track.
- **The payday checklist** in its three groups, each a list.
- **No plan yet:** an empty state with a "Set up your monthly plan" button. The drawer itself comes in Task 5; for now leave a prop `onEdit`.

- [ ] **Step 1: Write a failing test** with made-up data. Check that:
  - the header numbers render;
  - one card per pot;
  - the checklist groups;
  - the empty state appears when there are no plans.
- [ ] **Step 2:** Run it and expect it to fail. **Step 3:** Implement. **Step 4:** Run it and expect PASS.
- [ ] **Step 5: Commit** `feat(OC-0): Plan view in Finance`

### Task 5: Plan drawer (create and edit)

**Files:**

- Create `Plan/PlanDrawer.tsx` with its test.
- Wire it into PlanView with an "Edit plan" button and the empty-state button.

**Fields:**

- salary;
- start month;
- the pot rows, where each pot has:
  - name;
  - amount;
  - role;
  - location (via `CustomSelect`);
  - fund (via `CustomSelect`, with funds that aren't archived);
  - target;
  - due date;
  - "every N months";
  - remove, and move up or down.

**Behaviour:**

- "Add pot". A new plan starts from `STARTER_POTS`.
- A live line, "Left to place GH₵X", sits in `aria-live="polite"`. Save is disabled unless it is 0.
- Editing the current plan saves with `expectedUpdatedAt`.
- "Save as a new plan from <month>" sends `expectNew` with a new `startsOn`.
- Server errors show inline. Success shows a top toast.

- [ ] **Steps:**
  1. Write the failing tests: Save is disabled until the pots add up; the save payload is correct; a new plan starts from the starter pots.
  2. Run them and expect them to fail.
  3. Implement.
  4. Run them and expect PASS.
  5. Commit `feat(OC-0): edit the monthly plan`.

### Task 6: New salary and gig money drawers

**Files:**

- `Plan/RaiseDrawer.tsx`, `Plan/GigDrawer.tsx` and their tests.
- Buttons for both in PlanView.

**RaiseDrawer:**

- Inputs: the new salary, the yearly rent rise (default 0) and the start month (default next month).
- It shows `raisePreview` as a two-column table, old and new for each pot, with changed rows marked by text and not by colour alone.
- It lists the steps and any gap.
- Save calls `saveMoneyPlan` with `expectNew` and the new `startsOn`. It is disabled when there is a gap.

**GigDrawer:**

- Inputs: the amount and the invest share, a range from 50 to 100 with a visible value.
- It shows the four lines from `gigSplit`, read only. A note says to record the moves with Move money.

- [ ] **Steps:**
  1. Write the failing tests:
     - a preview table with the old and new amounts;
     - Save sends the new plan;
     - the gig lines for a made-up amount;
     - the investment share slider changes the split.
  2. Run them and expect them to fail.
  3. Implement.
  4. Run them and expect PASS.
  5. Commit `feat(OC-0): new salary and gig money calculators`.
