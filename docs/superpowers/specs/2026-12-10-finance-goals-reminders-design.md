# Finance: client money into goals, bill reminders, goal priority and inflation

Date: 2026-12-10. Follows PR #315 (bills, set aside, emergency card).

## Why

The owner wants her money to "move from zero to higher": salary and client money
should both work toward the house and car goals, bills should never slip, and
goal targets should keep up with Ghana's prices. PR #315 left three gaps:

1. Client money that wasn't pointed at a fund skips goals: the suggested split
   goes rent → emergency → investment pots.
2. Nothing reminds her that a bill is due.
3. Goals are funded soonest-date first with no way to say one matters more, and
   a target set today buys less by the time it's reached.

## Goals

- Suggested split for client money funds goals after rent and emergency.
- An email a few days before a fixed bill is due and when it's overdue, plus a
  "due soon" state in the Bills tab.
- Each goal fund can have a priority and a yearly inflation rate; both feed the
  payday plan.

## Non-goals

- No SMS or push reminders. No reminders for prepaid bills (they have no due day).
- No projected finish dates or house/car templates yet (later PR).
- No change to rent, bills or the cut order of needs.

## Decisions (builder's calls, marked)

### 1. Client money into goals

`suggestClientSplit` order: rent (what it still needs) → emergency share (as
today) → **each goal, up to one payday's worth of its set-aside amount, in
goal order** → the rest to the short-term and long-term pots.

- _Builder's call:_ "one payday's worth" is the goal's `wantedMinor` (its ask
  before any cut to fit the salary), and no more than the goal still needs. It
  puts a goal ahead of schedule when the salary already covered it, which is
  the point of extra money. A bigger cap would drain the pots on one payment.
- Goals that ask nothing this payday (reached, date passed) get nothing.

### 2. Bill reminders

- A new state in `billsThisMonth`: **`soon`**: a fixed bill, unpaid, due today
  or within the next 3 days. `due` stays for later dates. The Bills tab shows
  "Due today" / "Due in N days" for `soon` rows.
- New endpoint `POST /api/bill-reminders-due`, outside `/api/finance*`, called by
  a new step in the daily job (`maintenance-offers.yml`, 08:00 UTC, which is
  08:00 in Ghana) with `CRON_SECRET` in `x-cron-key`, like `/api/payday-brief-due`.
- It reads the ledger, works out this month's bills with a server copy of
  `billsThisMonth` (`api/shared/finance/bills.js`, kept equal to the client by a
  parity test, as the plan is), and picks rows in state `soon` or `overdue`.
- **Once per bill, per month, per stage:** for each picked row it first creates a
  marker `bill-reminder-<billId>-<month>-<soon|overdue>` (create-only, outside the
  ledger version, like the payday brief marker). A row whose marker exists is
  skipped. So a bill gets at most two emails a month.
- One email to `RESEND_TO_EMAIL` per run, listing every bill picked that day,
  through the existing `sendEmail`.
- _Builder's call:_ markers are written before sending. If the send fails the
  endpoint answers 502, the job fails and GitHub emails her, so a lost reminder
  is never silent. A retry won't resend (no double emails).
- Kill switch `FINANCE_REMINDERS=off`. Answers `{ sent: n }` or
  `{ skipped: "off" | "no recipient" | "none" }`.
- Cost: at most one email a day, from a job that runs once a day.

### 3. Goal priority and inflation

Two optional fields on goal funds (old records read as the defaults):

- `priority`: 1 High, 2 Normal (default), 3 Low.
- `inflationPct`: yearly rate, 0–30, one decimal; 0 (default) means off.

Set-aside order becomes **priority, then date, then Funds order, then name**.
When the salary can't cover the set-aside, the last goal in that order gives
way first (as today), so low priority is cut before high. The client split
uses the same order.

Inflation applies to goals with a target and a date. The target is in today's
cedis. What the plan saves toward is

```
target × (1 + inflationPct/100) ^ (days from today to the date / 365.25)
```

rounded up to the cedi (`inflatedTarget`). The Funds list shows "About GH₵X
by <date> at N% a year" under such a goal's target.

The form's hint cites the research note (2026-12-09-finance-research.md):
headline inflation 5.4% and housing and utilities 9.7% in November 2026
(Ghana Statistical Service via GNA, Dec 2026). _Builder's call:_ it suggests
5.4% when she isn't sure. It names no figure for land or building costs,
because we have none.

Server parity: `api/shared/finance/plan.js` gets the same order and inflation,
since the payday brief's facts use it. `parseFund` validates both fields.

## Done when

- Tests: split into goals, priority order and cut, inflated target, `soon`
  state, reminder endpoint (auth, off, markers, once per stage, send failure),
  parity of bills and plan.
- Type-check, lint, format, build, full suite green; review lanes; screenshots at
  390 and 1280 in light and dark.

## Decided in review

- **A failed email is tried again.** A marker is claimed (on its etag) before
  the send and stamped `sentAt` after it. A claim with no `sentAt` older than
  10 minutes may be claimed again, so a Resend failure means the next daily run
  resends it. Overlapping runs still send once. (Markers can't be deleted
  without bumping the ledger version, which would make open forms stale.)
- **Bills early next month.** In the last 3 days of a month the job also looks
  at next month, so a bill due on the 1st to 3rd gets its "due soon" email in
  time. Payments for it made in the old month count toward the old month (as
  everywhere in Bills), so an early payment doesn't stop that email. The Bills
  tab still shows only this month.
- **Overdue is one email a month.** No daily nagging; the Bills tab keeps
  showing it overdue.
- **Goal fields stay on goals.** The server keeps `priority` and `inflationPct`
  only on goal funds; any other fund, or a goal saved without them, gets
  normal priority and no inflation.
- The email subject is one line, at most 120 characters; the body lists every bill.
- The Funds card labels the target "Target (today's prices)" when inflation
  applies, and says what it will cost by the date.
