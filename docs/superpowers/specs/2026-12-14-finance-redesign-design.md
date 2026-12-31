# Finance redesign: payday at the centre

Date: 2026-12-14. Status: direction approved by Illona ("yes" to the Now mock and to
merging Plan and Budget; "proceed to build"). Mocks:
`scratchpad/finmock/now.html`, `paid.html`, `paid-done.html` (session scratchpad, not in the repo).

## Problem

Finance grew to nine views (Plan, Bills, Brief, Overview, Funds, Budget, Spending,
Transactions, Expected). Recording money happens in six places, nothing records the
salary for her, and three plans disagree: the profile salary, the Budget's take-home and
its lines, and each fund's monthly amount. The emergency fund shows two different
months-covered figures.

## Direction

Payday is the centre, and money is shown moving. Nine views become six areas:

| Area              | Holds                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Now** (default) | Quick record box; the payday panel (flow from salary into every line, "I got paid", "Change the split"); four figures; Coming up; Lately                                 |
| **Pots**          | Rent card and Record rent paid, emergency fund in months, wealth figures (Overview's), wealth projection, every fund (New fund, move money, history, archive)            |
| **Activity**      | Spending against the plan (month picker, figures, where it went, biggest costs, paid from savings, six months) and every transaction (filters, full Record form, delete) |
| **Coming in**     | Expected income (client payments, receive with split, link, undo, cancel) and the cedi rates                                                                             |
| **Brief**         | The payday brief, unchanged                                                                                                                                              |
| **Setup**         | Plan settings (salary history, payday, shares, funds the plan uses) and Bills                                                                                            |

Every existing action stays; it moves to one of the six. No side drawers: changes happen
in place inside the panel they belong to.

## Plan and Budget become one

The payday split (`utils/finance/plan.ts`) is the plan. The Budget editor goes. Anything
that read "the budget" now reads the month's payday plan:

- **Spending against plan**: bills are planned per bill category, transport against the
  transport line, and upkeep against every other spending category together.
- **Six months chart**: planned = bills + transport + upkeep of that month's plan.
- **Saved to wealth / streak**: planned = the plan's lines into wealth funds.
- **Emergency months**: one figure everywhere, `plan.emergency.monthsCovered`.

Saved Budget records stay in Cosmos untouched. Their spending labels are still offered as
categories when recording, so old entries keep their names. Nothing is migrated or deleted.

## I got paid

In place inside the payday panel:

- Salary received (defaults to the plan's salary) and Arrived on (defaults to today).
- **Into pots**: each plan line that has a fund (rent top-up, savings to the one emergency
  fund, each goal set aside, short-term, long-term), with the fund's balance before → after
  and an editable amount.
- **Kept to spend**: bills, transport and upkeep, as cash.
- A placed meter: pots plus kept against the salary. Pots over the salary is refused.
- One button: Move GH₵ X into pots. Cancel returns focus to I got paid.

Server: a new `recordPayday` action writes the income (`payday-<month>`, category Salary)
and each deposit (`payday-<month>-<n>`) in one batch, so nothing is half recorded and the
same payday can't be recorded twice. `undoPayday` removes them all in one batch, with the
same ledger checks as deleting (no fund below zero, no archived fund). Both carry `version`.

Done state: a success strip in the panel ("Salary recorded · GH₵ X moved into N pots") with
Undo, announced through the tab's status region. The split figures update from the reload.

The client payment offer shown in the mock ("add a client's GH₵ 7,500 to this payday") is
not built: receiving client money keeps its own flow under Coming in, reachable from Coming up.

## Quick record

One labelled text box: "spent 45 trotro", "got 8000 from Prince", "500 into emergency",
"took 200 out of laptop", "paid 300 from rent". A pure parser
(`utils/finance/quickRecord.ts`) turns it into a transaction: type, amount, category,
fund, date (today, or "yesterday"), note. What it understood shows as chips and is
announced. Record saves it through `addTxn`. Text it can't place keeps Record disabled and
says what's missing. "More options" opens the full Record form (Activity) for anything else.

## Constraints kept

- Every write sends `version`; edit forms send `expectedUpdatedAt`; 409 STALE stays.
- `plan.ts` ↔ `api/shared/finance/plan.js` parity: the split math is unchanged.
- Accessibility behaviours the tests cover: one polite status region; focus into a form
  when it opens and back to its opener when it closes; focus to the next row when a row
  leaves; `aria-pressed` view pills. The flow chart is decorative (`aria-hidden`); the
  same lines are a real list beside it.
- Kill switches and caps (`FINANCE_AI`, `FINANCE_REMINDERS`, `FINANCE_BRIEF_MONTHLY_CAP`)
  untouched.
- Tokens only, light and dark, 390 to 1440 with no sideways scroll, 44px targets, 13px floor.
