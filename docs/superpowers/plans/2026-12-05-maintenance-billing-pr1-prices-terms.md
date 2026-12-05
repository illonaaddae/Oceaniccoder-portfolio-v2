# Maintenance billing PR 1: monthly and yearly plan prices, and the terms page

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each maintenance plan on a quote gets a monthly price, plus an optional yearly price at a small discount. The quote page and the offer email show both. A draft "Maintenance plan terms" page goes live at `/maintenance-terms` once the owner approves its wording.

**Architecture:**

- The stored plan changes from `{ priceMinor, period }` to `{ monthlyMinor, yearlyMinor }`. The server parser and `maintenanceView` read old quotes as before: an old monthly plan becomes monthly-only and an old yearly plan becomes yearly-only. An old plan saved again must have a monthly price.
- The editor gets an "Also offer yearly" checkbox. Ticking it fills the yearly price with 11 × monthly.
- Nothing in this PR bills anyone. The offer email's "Choose a plan" link comes in PR 2, together with the page it opens.

**Tech stack:** Azure Functions (CommonJS, Vitest) in `api/`, and React 19 + TS + Tailwind (Vitest + Testing Library) in `src/`.

**Spec:** `docs/superpowers/specs/2026-12-05-maintenance-billing-design.md` (approved 2026-12-05).

## Global Constraints

- **Plan prices:** every plan has a monthly price. Yearly is optional, at a small discount. When yearly is first ticked, the editor fills it with 11 × monthly, and the owner can edit it.
- **Terms:**
  - The client is charged each period until they cancel.
  - Cancelling stops future charges.
  - The period already paid, including the rest of a yearly plan, is not refunded.
  - The owner approves the wording before release. Do not invent other business terms.
- **Design and accessibility:**
  - Design tokens only, no raw hex. WCAG 2.2 AA, a label on every input, 44px targets, visible focus.
  - Check 390 and 1280 in light and dark, with no horizontal scroll at 390.
- **Code:** no `any` without a comment.
- **Commits:** `type(OC-0): …`, with no AI attribution.
- **Before every commit:** `npm run type-check`, `lint`, `format:check`, `build` and `npm test`.

## Review Focus

1. **A quote saved before this change** (`priceMinor` and `period: "year"`) shows the same price and period on the client page and in the offer email as before. Tests: Task 1 and Task 3.
2. **Unticking yearly on a saved plan** saves `yearlyMinor: null`, not 0. A null yearly price is never a validation error. Tests: Task 1 and Task 2.
3. **Ticking yearly before entering a monthly price** gives a blank yearly box that says it needs a price. It is not a silent 0. Test: Task 2.
4. **A USD quote's yearly price** is formatted in USD everywhere. Tests: Task 3 (quote page) and Task 1 (email view).
5. **Re-saving an old yearly-only plan** is refused with "Enter a monthly price above zero." on that row. It doesn't crash, and the plan isn't dropped. Test: Task 1.

---

### Task 1: Server: plan prices in the parser, the views and the offer email

**Files:**

- Modify:
  - `api/shared/quotes/model.js`: `parseMaintenance`, and `LIMITS` stays as is.
  - `api/shared/quotes/views.js`: `maintenanceView` and `maintenanceOfferEmailView`.
  - `api/shared/email/quoteEmails.js`: `planCard`, the plan lines in the `maintenanceOffer` text, and `PER`.
  - `api/shared/email/samples.js`: the `maintenanceOffer` sample.
- Test:
  - `api/shared/quotes/model.test.js`
  - `api/shared/quotes/views.test.js`
  - `api/shared/email/quoteEmails.test.js`

**Interfaces:**

- **Produces:** the stored and viewed plan is `{ id, name, monthlyMinor: number | null, yearlyMinor: number | null, includes }`. At least one price is non-null in a view. A freshly parsed plan always has `monthlyMinor` set.
- **Exported helper:** `planPrices(p) -> { monthlyMinor, yearlyMinor }` in `model.js`. It maps old rows: `period: "year"` gives `{ monthlyMinor: null, yearlyMinor: priceMinor }`, and otherwise `{ monthlyMinor: priceMinor, yearlyMinor: null }`. A row that already has `monthlyMinor` or `yearlyMinor` is returned as it is.
- **Email view plan:** `{ name, monthly: string | null, yearly: string | null, includes: string[] }`, with formatted money.

- [ ] **Step 1: Write the failing tests.**
  - **`model.test.js`:**
    - `parseMaintenance keeps a monthly and an optional yearly price`: `{ plans: [{ name: "Care", monthlyMinor: 40000, yearlyMinor: 440000, includes: "" }] }` gives a plan with `monthlyMinor: 40000, yearlyMinor: 440000`.
    - `yearlyMinor null or "" is no yearly price`: the result has `yearlyMinor: null` and no errors.
    - `refuses a missing monthly price`: `monthlyMinor: 0` gives `errors["maintenance.plans.0.monthlyMinor"] === "Enter a monthly price above zero."`.
    - `refuses a yearly price of zero or less when one is set`: `yearlyMinor: -5` gives `errors["maintenance.plans.0.yearlyMinor"] === "Enter a yearly price above zero, or untick yearly."`.
    - `an old yearly-only plan saved again asks for a monthly price`: `{ priceMinor: 500000, period: "year" }` gives the monthlyMinor error, and the row is not dropped.
  - **`views.test.js`:**
    - `maintenanceView reads old plans`: `{priceMinor: 40000, period: "month"}` gives `{monthlyMinor: 40000, yearlyMinor: null}`, and `{priceMinor: 500000, period: "year"}` gives `{monthlyMinor: null, yearlyMinor: 500000}`.
    - `maintenanceOfferEmailView formats both prices in the quote's currency`: a USD quote with `monthlyMinor: 2000, yearlyMinor: 22000` gives `monthly: "US$20.00"` (whatever `formatMoney` gives for USD) and `yearly` likewise. A null price gives null.
  - **`quoteEmails.test.js`:**
    - `the offer shows the monthly price and an "or … per year" line`: the HTML contains `per month` and `or GHS 4,400.00 per year`. The text part contains `Care: GHS 400.00 per month, or GHS 4,400.00 per year`.
    - `a yearly-only old plan shows per year with no monthly line`.
- [ ] **Step 2: Run** `npx vitest run api/shared/quotes api/shared/email`. **Expected:** the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **Parser:** `parseMaintenance` reads prices through `planPrices`. It drops a plan row only when its name, both prices and includes are all blank. It validates as in Step 1, and emits only `monthlyMinor`, `yearlyMinor` and the other fields, no `priceMinor` or `period`. Remove `MAINTENANCE_PERIODS` if it becomes unused.
  - **Views:** `maintenanceView` maps every plan through `planPrices`.
  - **Email:**
    - `planCard`: the highlight is the monthly price with "per month", or the yearly price with "per year" when the plan has no monthly price. Under it goes one line, `or <yearly> per year`, when the plan has both.
    - Update the text lines and the sample to match.
- [ ] **Step 4: Run** `npx vitest run api`. **Expected:** all pass.
- [ ] **Step 5: Commit:** `feat(OC-0): give maintenance plans a monthly and an optional yearly price`.

### Task 2: Editor: monthly price and "Also offer yearly"

**Files:**

- Modify:
  - `src/types/quote.ts`: `MaintenancePlan` becomes `{ id; name; monthlyMinor: number | null; yearlyMinor: number | null; includes }`. Remove `MaintenancePeriod` if it becomes unused.
  - `src/components/AdminDashboard/tabs/Quotes/MaintenanceEditor.tsx`
  - `src/utils/quoteMath.ts`: `standardMaintenancePlans` gets Care at 40000 monthly and 440000 yearly, and Care Plus at 90000 monthly and 990000 yearly.
- Test:
  - `src/components/AdminDashboard/tabs/Quotes/MaintenanceEditor.test.tsx`
  - `src/utils/quoteMath.test.ts`

**Interfaces:**

- **Consumes:** the plan shape from Task 1. Error keys are `maintenance.plans.<i>.monthlyMinor` and `.yearlyMinor`.
- **Produces:** `yearlyFromMonthly(monthlyMinor: number) -> number` (11 × monthly) in `quoteMath.ts`.

- [ ] **Step 1: Write the failing tests.**
  - **`MaintenanceEditor.test.tsx`:**
    - `each plan has a monthly price and no yearly price until ticked`: there's a "Monthly price for plan 1" input, the checkbox "Also offer yearly for plan 1" is unticked, and there's no yearly input.
    - `ticking yearly fills 11 × the monthly price`: enter 400 monthly, tick, and "Yearly price for plan 1" shows 4,400. The saved plan has `yearlyMinor: 440000`.
    - `unticking yearly saves no yearly price`: the saved plan has `yearlyMinor: null`.
    - `ticking yearly with no monthly price leaves yearly blank`: the yearly input is empty, and the saved plan has `yearlyMinor: 0` so the server error shows. Then rerender with errors `{ "maintenance.plans.0.yearlyMinor": "…" }` and check the message is tied to the input through `aria-describedby`.
    - `the hint under yearly says a year costs one month less by default`.
  - **`quoteMath.test.ts`:** `yearlyFromMonthly(40000) === 440000`.
- [ ] **Step 2: Run** `npx vitest run src/components/AdminDashboard/tabs/Quotes/MaintenanceEditor.test.tsx src/utils/quoteMath.test.ts`. **Expected:** FAIL.
- [ ] **Step 3: Implement.**
  - **Prices:** replace the price input and period select with "Monthly price" (the existing `PriceInput`).
  - **Yearly:** add a real `<input type="checkbox">` with a visible label "Also offer yearly", in a 44px target. When it's ticked, a "Yearly price" `PriceInput` appears, filled with `yearlyFromMonthly(monthly)` when monthly > 0. The hint reads "Filled in as 11 months, so a year costs one month less. Change it if you like."
  - **Unticking** sets `yearlyMinor: null`.
  - **Blank plan:** `emptyPlan()` gives `monthlyMinor: 0, yearlyMinor: null`. `isBlankPlan` checks both prices.
  - **Layout:** the grid stays single-column at 390.
- [ ] **Step 4: Run** the same command plus `npm run type-check`. **Expected:** PASS and no type errors. Fix every TS error the type change exposes in other files, including tests.
- [ ] **Step 5: Commit:** `feat(OC-0): set a monthly price and an optional yearly price per maintenance plan`.

### Task 3: Client quote page shows both prices

**Files:**

- Modify: `src/components/Quote/ProposalSections.tsx` (`Maintenance`, `maintenanceIntro`).
- Test: `src/components/Quote/Maintenance.test.tsx`.

- [ ] **Step 1: Write the failing tests.**
  - `a plan shows its monthly price and "or <yearly> / year"`, for a GHS quote.
  - `an old yearly-only plan shows "/ year" only`.
  - `a USD quote formats the yearly price in USD`.
  - `the intro says "a monthly plan" when no plan offers yearly, and "a plan" otherwise`.
- [ ] **Step 2: Run** `npx vitest run src/components/Quote/Maintenance.test.tsx`. **Expected:** FAIL.
- [ ] **Step 3: Implement** with tokens only. The yearly line is `text-sm`, `var(--text-secondary)`, under the main price, and the card still keeps together when printed.
- [ ] **Step 4: Run** the tests. **Expected:** PASS.
- [ ] **Step 5: Commit:** `feat(OC-0): show monthly and yearly maintenance prices on the quote`.

### Task 4: Draft "Maintenance plan terms" page

**Files:**

- Create:
  - `src/components/MaintenanceTerms/MaintenanceTermsPage.tsx`, following `PrivacyPage.tsx`: `Helmet` title and description, one `h1`, sections, `LAST_UPDATED`, and the contact email `hello@oceaniccoder.dev`.
  - `src/components/MaintenanceTerms/MaintenanceTermsPage.test.tsx`
- Modify:
  - `src/routes/publicRoutes.tsx`: add `/maintenance-terms`, lazy, like `/privacy`.
  - `src/components/Footer/Copyright.jsx`: add a link beside Privacy.

**Copy:** only what the spec and the owner set, in plain words:

- **What a plan is:** the support listed on your quote, for a monthly or yearly price.
- **When billing starts:** the day your free support ends, or the day you choose a plan if that's later.
- **Paying by card:** you're charged automatically each month or year until you cancel. You agree to this with a box you tick yourself.
- **Paying by invoice:** an invoice is emailed 3 days before each due date, and you pay it with MoMo, card or bank transfer.
- **Missed payment:** reminders after 3 and 6 days, and the plan stops on day 7. You can start again at any time.
- **Cancelling:** from your plan page at any time. Your plan runs to the end of the period you've paid for, with no further charges. The period already paid, including the rest of a yearly plan, is not refunded.
- **Price:** fixed when your plan starts.
- **Contact:** the email address.

The page has no business terms beyond these.

- [ ] **Step 1: Write the failing tests:**
  - `renders one h1 "Maintenance plan terms" and each section heading`;
  - `says the paid period isn't refunded`;
  - `links the contact email`;
  - `the route renders the page`;
  - `the footer links to it`.
- [ ] **Step 2: Run** `npx vitest run src/components/MaintenanceTerms src/components/Footer`. **Expected:** FAIL.
- [ ] **Step 3: Implement** the page and the route.
- [ ] **Step 4: Run** the tests. **Expected:** PASS.
- [ ] **Step 5: Commit:** `feat(OC-0): add a draft maintenance plan terms page`.
- [ ] **Step 6: Get the owner's approval.** Show the owner the page text (Cockpit) and wait for her approval or changes before the PR is raised. Merging this PR publishes the page.

### Task 5: Verify, gate, PR

- [ ] **Run the gates:** `npm run type-check && npm run lint && npm run format:check && npm run build && npm test`, with all green.
- [ ] **Screenshot** the editor plan row, the quote's Maintenance card and `/maintenance-terms` at 390 and 1280, in light and dark, against `npx vite --port 5199 --strictPort` with mocked APIs. Check there's no horizontal scroll and tab through once.
- [ ] **Run the pre-PR gate** lanes: code quality, security, accessibility, UI/UX, tests, and compliance (the terms page). Fix Critical and Important findings with a failing test first.
- [ ] **Raise the PR** with the template, every section filled, and the gate table. Title: `feat(OC-0): monthly and yearly maintenance prices, and a draft terms page`.
