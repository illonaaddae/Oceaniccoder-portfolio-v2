# Finance redesign: implementation plan

Spec: `docs/superpowers/specs/2026-12-14-finance-redesign-design.md`. Branch
`feat/OC-0-dashboard-redesign`. Each task: failing test first, then code, then the
Finance tests; commit per task.

1. **Server: record and undo a payday.** `recordPayday` and `undoPayday` in
   `api/finance/actions.js`; `parsePaydayDeposits` in `api/shared/finance/model.js`.
   Tests in `api/finance/finance.test.js`: one batch, ids `payday-<month>[-n]`, refuses a
   second record, a deposit to an archived fund, deposits over the salary, a stale
   version; undo removes every part, refuses when a fund would go below zero.
   Client: `financeApi.recordPayday` / `undoPayday`.
2. **Payday pots.** `src/utils/finance/payday.ts`: which plan lines go into pots and
   which stay as cash, each pot's balance before; whether a month's payday is recorded.
3. **One plan for spending.** `src/utils/finance/planSpending.ts`: spending against the
   plan (bills per category, transport, upkeep as everything else), planned living and
   planned wealth saving for any month. Replaces every Budget read in the views.
4. **Quick record parser.** `src/utils/finance/quickRecord.ts` with tests for spent, got,
   into, out of, paid from, amounts with commas and decimals, yesterday, unknown text.
5. **Now view.** `Now/QuickRecord.tsx`, `Now/PaydayPanel.tsx` (flow chart, I got paid
   form, done strip with Undo, Change the split = the old plan lines and their forms),
   figures, Coming up, Lately. Plan setup card when there is no profile.
6. **Pots, Activity, Coming in, Setup.** Move RentCard and EmergencyCard out of
   PlanView into `PlanCards.tsx`; Pots = those + wealth figures + FundsView; Activity =
   SpendingView (on the plan) + TransactionsView; Coming in = ExpectedView + RatesCard;
   Setup = plan settings + BillsView. Remove BudgetView, OverviewView and PlanView.
7. **Tab.** Six area pills, Now first. Update FinanceTab, PlanView and ClientPayments
   tests to the new areas; drop the Budget editor tests.
8. **Check.** type-check, lint, format, colors, vitest, build; live axe on every area at
   1280 and 390, light and dark; screenshots reviewed.
