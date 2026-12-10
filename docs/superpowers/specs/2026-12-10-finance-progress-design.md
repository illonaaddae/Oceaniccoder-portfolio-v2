# Finance progress page: short design

Date: 2026-12-10. Size: a small change (one new view, two pure helpers, no new data).

## Why

The owner asked for a page that shows progress over time: is the money the owner
keeps growing, and is a steady share of what comes in being saved. Today the
Overview shows one month at a time, so the trend is invisible.

## What the data can honestly say

- Fund balances are the same ones the Funds view already shows: opening
  balances plus every deposit, withdrawal, transfer and fund spend.
- Cash is different: there is no opening cash balance and no record of debts. A
  "net worth" line built from it would claim more than the data knows.
- So the page shows **total saved across funds**, not net worth, and says so
  in one line under the chart. Interest a fund earns counts only once it is
  recorded as a deposit; the note says that too.
- Savings rate uses the Overview's existing definition (`monthSummary`): money
  that went into wealth funds that month, over income recorded that month.
  A month with no income has no rate (shown as "No income recorded").

## Goals

- A **Progress** view in the Finance row, after Overview.
- Three figures at the top: total saved now; the change over the months shown;
  the average savings rate across months that had income.
- Chart 1, **Total saved**: one line, the total of all fund balances at the end
  of each month, for the last 12 months (fewer if records start later).
- Chart 2, **Savings rate**: one bar per month.
- Each chart has a hover tooltip and its own "Show … as a table" disclosure
  (the Analytics `TableDisclosure`); the tables serve keyboard and screen
  reader users, since the drawn charts are hidden from them.
- An empty state when there are no transactions yet, and a different line
  when every record is dated after this month.

## Non-goals

- Net worth, debts, a cash opening balance, investment market values.
- Date range filters (12 months is enough for now; easy to add later).
- Any server or stored-data change.

## Approaches

1. **Compute from the transactions on the client (chosen).** The data is
   already loaded by `useFinance`; month-end balances are a running sum. No
   API change, no migration, always consistent with the other views.
2. Store a monthly snapshot on the server. Gives true history if records are
   edited later, but needs a job, a new record kind and backfill; not worth it
   while every balance can be recomputed exactly.
3. A single stat tile with no chart. Too little: the point is the trend.

## Builder's calls

- Helpers in `src/utils/finance/progress.ts`: `savedAtMonthEnd(txns, month)`,
  `progressSeries(txns, funds, endMonth, count)` (one point per month:
  `{ month, savedMinor, incomeMinor, savedToWealthMinor, rate }`) and
  `progressTotals(series)`. The average rate is weighted by income, so one
  small month can't swing it.
- recharts (already a dependency), one axis per chart (never a dual axis),
  single series so no legend; colour `--analytics-s-invoice`, grid
  `--analytics-line`, text in text tokens. Charts are `aria-hidden`; the table
  and the figures carry the meaning.
- Two charts rather than one, because the two measures use different scales.
