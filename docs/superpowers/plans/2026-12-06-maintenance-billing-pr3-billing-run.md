# Maintenance billing PR 3: the daily billing run

> Executed natively (superpowers:executing-plans). The owner asked on 2026-12-06 for PR 3 and
> PR 4 to be built end to end while she was away, so the rulings below are the builder's calls,
> listed for her review.

**Goal:** every open maintenance plan is billed without the owner doing anything: the first-payment
email, card renewals, invoices, reminders, the day-7 stop, switching method and ending at
`cancelAt`.

**Spec:** `docs/superpowers/specs/2026-12-05-maintenance-billing-design.md`.

## Design

- **One pure step per plan per run:** `billingStep(plan, today)` in
  `api/shared/quotes/billingRun.js` returns at most one of `end`, `stop`, `remind`, `firstPay`,
  `charge`, `invoice`, `missed`, or null. `runBilling(svc, deps)` loops the open plans and applies
  each step with `repo.updateWith` (the plan's etag is the claim), then sends the emails.
- **Plan fields added:** `dunning: { period, since, reminders } | null` (since = the day the first
  ask or the missed email went out), `invoicedPeriod`, `stoppedAt`, `methodChangedAt`. Status
  `overdue` joins `OPEN_STATUSES`; `stopped` is terminal.
- **Order in a step:** `cancelAt` reached → `end`. Dunning for the current period → `stop` at day
  7, `remind` at day 3 and 6 (a late run sends only the latest reminder). First period unpaid on
  or after `startsOn` → `firstPay` (the email is day 0). Card with a saved card, on or after the
  due date → `charge`. Otherwise (invoice, or card with no saved card): `invoice` from 3 days
  before the due date, `missed` the day after the due date.
- **Charging:** a payment row with reference `mnt-<planRecordId>-<n>` is created first (a second
  run gets 409 and only settles), then Paystack `charge_authorization` with
  `metadata.kind = "maintenance"`, then `settleMaintenancePayment`, which verifies and activates as
  in PR 2. A card past its expiry month is not charged: `missed` straight away. A pending charge is
  checked on the next run. A charge Paystack has never heard of a day later is marked failed.
- **Plan page:** `payable` covers the first period, an invoice period from 3 days before it is due,
  a card plan with no saved card in that window, and any overdue period. An overdue card plan may
  pay by card or Mobile Money and stays on card. A new action `method` switches card ↔ invoice;
  switching to card records the consent again. Cancelling an overdue plan ends it at once.
- **Run endpoint:** `POST /api/quote-plan-billing` with `x-cron-key`, called by
  `maintenance-offers.yml` after the offers. `MAINTENANCE_BILLING=off` (or an invalid value)
  skips every plan. A 30-second budget: plans left over answer `more: true`, and the workflow
  calls again up to 5 times.
- **Emails:** client: first payment, invoice, payment missed, reminder, plan stopped; owner:
  payment missed, plan stopped. One preview sample each. Receipts now show the period paid.

## Rulings

1. A missed invoice counts from the day after its due date, so the client has the whole due day.
2. The first period has the same reminders: the first-payment email is day 0, reminders on days 3
   and 6, stopped on day 7. The owner is not alerted on day 0 for a first payment.
3. A declined card is not retried automatically within the period; the client pays from the link.
4. Days in a reminder run count from the day the missed email went out, not the due date, so a
   late or paused run doesn't skip the client's warning. A pause during reminders still counts.
5. Each email goes out after its write wins, so a re-run never sends it twice; a failed email is
   logged and counted, not retried.
6. Switching method sends no email. Switching card → invoice forgets the saved card. A card plan
   with no saved card is billed like an invoice, and paying by card saves the card.
7. A later period paid by card on a card plan replaces the saved card only when Paystack marks the
   new one reusable; it never moves the plan to invoices.
8. Reaching `cancelAt` ends the plan with no second email (the client was told when cancelling).
9. A stopped plan forgets the saved card.

## Tasks

1. `billingStep` + plan rules (`payable`, `OPEN_STATUSES`, `autoReference`, `cardExpired`,
   `periodStart`) with tests.
2. Paystack `chargeAuthorization`; `runBilling` executor; `settleMaintenance` clears dunning and
   updates cards per ruling 7; repo `listOpenPlans` (Cosmos + fake). Tests with the fake repo.
3. Emails, views, notifier and samples.
4. `/api/quote-plan-billing` and the workflow call; `quote-plan` pay/cancel/method changes.
5. Plan page: overdue state, renewal pay, switch method. Tests.
6. Docs (`CLAUDE.md`, spec), gate.
