# Maintenance billing: design

Owner approval of the approach: 2026-12-05 (option C, client self-serve, monthly with an optional
yearly price, billing run by the site: approach B; card fallbacks and terms confirmed the same
day). This document awaits her approval.

## Intent

After a project launches, the owner offers maintenance plans on the quote, and a daily job emails
the client the plans a week before the free support period ends. That email ends with "Reply or
WhatsApp me to start a plan", and nothing happens after it: no plan record, no billing, no
reminders. The owner wants clients to start and pay for a plan themselves, from that email, and
to see every client's plan in one place.

Many of her clients in Ghana pay by mobile money, which can't be charged automatically. So each
client picks between a card that is charged automatically and an invoice each period that they pay
themselves (MoMo, card once, or bank transfer).

**Success:** a client gets the offer, picks a plan, a billing period and how to pay, and from then
on is billed without the owner doing anything. A missed payment gets reminders and stops the plan
after a week. The owner sees each client's status, next date and payment history in a Maintenance
tab.

## Goals

- **Choose from the email:** the offer email has a "Choose a plan" link to a plan page.
- **The client picks:**
  - one of the quote's plans;
  - monthly, or yearly where the plan has a yearly price;
  - card (automatic) or invoice (pay each period).
- **Monthly is the main price.** Yearly is optional per plan, at a small discount. The editor
  fills the yearly price as 11 × monthly; she can change it or leave yearly off.
- **When billing starts:** on the day the free support ends, even if the plan is chosen earlier.
  A plan chosen after that day starts the day it is chosen.
- **First payment:** always made by the client, from a "Pay your first month/year" email sent on
  the start date (or straight away on the plan page when the start date is today). Paying by card
  saves the card for automatic renewals.
- **Renewals:**
  - **card:** charged on the due date;
  - **invoice:** emailed 3 days before the due date, due on that date. _(Builder's call.)_
- **Missed payment** (the card declines, or an invoice is unpaid on its due date):
  - **Day 0:** the client gets an email with a pay link, and can pay by MoMo or bank instead. The
    owner gets an alert.
  - **Days 3 and 6:** reminders to the client.
  - **Day 7:** the plan is **stopped**. The client and the owner get an email. The client can start
    again from the same link.
- **Cancel:** the client can cancel from the plan page (linked from every receipt and invoice
  email). The plan stays active to the end of the paid period, then ends with no further charges.
  Cancelling before the first payment ends the plan at once.
- **Maintenance tab** (admin sidebar, Business group). One row per plan: client, project or quote,
  plan, monthly or yearly, card or invoice, status, next date, amount. Opening a row shows the
  payment history and the events (started, paid, failed, reminders, stopped, cancelled).
  Actions:
  - **Cancel**;
  - **Send pay link again**;
  - **Mark paid** for a bank transfer, with the reference.

## Non-goals

- The owner setting up a plan by hand. A client who messages her gets the same link. Deferred.
- Paystack Subscriptions (approach A, below).
- Proration, or changing plan or period mid-period. The client cancels and starts again.
- Taxes, refunds and partial payments.
- Automatic MoMo debits. Paystack can't do them.
- Changing a plan's price for clients already on it. The price is fixed when the plan starts.

## Anti-goals

These would make it a failure even if it worked:

- A card charged twice for one period, or charged after the client cancelled or the plan stopped.
- A client charged on a recurring basis without clearly agreeing to it, or unable to find how to
  cancel.
- Card details or Paystack's reusable authorization reaching the browser, logs or emails.
- A billing failure that nobody hears about.

## Approaches

- **A. Paystack Subscriptions.** A matching plan in Paystack for each price, and Paystack charges
  on its own schedule.
  - **Rejected:** the billing state would be split between Paystack and the site. Card clients
    would get Paystack's emails, and the reminders and the day-7 stop would differ by payment
    method. Every price would need a Paystack plan.
- **B. The site runs the schedule (chosen).** The first card payment gives a reusable
  authorization. The daily job charges it (Paystack `charge_authorization`) when due and sends
  the invoices, reminders and stops.
  - **Why:** one schedule, one set of emails and the same rules for every client.
  - **Cost:** the charging step and its safeguards are ours to write.
- **C. Invoices only.** Every client pays each period themselves.
  - **Rejected:** the owner chose to offer an automatic card option.

## Constraints

- **Stack:** Azure Functions (CommonJS) in `api/` and React and TS in `src/`, as in `CLAUDE.md`.
  Paystack is the processor already used by `/api/quote-pay` and `/api/paystack-webhook`.
- **Amounts:** worked out on the server from the stored plan snapshot. The quote's currency, in
  minor units.
- **Webhook:** signature verified, as now. A new `metadata.kind = "maintenance"` branch, beside
  `"quote"` and invoices.
- **Daily job:** the existing `maintenance-offers.yml` cron (08:00 UTC, `CRON_SECRET`) gains a
  second call. It catches up: everything due at or before now is handled, so a missed day is
  billed the next.
- **Kill switch:** `MAINTENANCE_BILLING=off` stops all charging, invoices and reminders. Pages
  still load, and the tab shows that billing is paused. Unset or `on` means on; any other value is
  refused and logged, in the same style as `QUOTE_ACCESS_GATE`.
- **Client access:** the plan page is reached through the quote's link (`/q/:token/plan`) and sits
  behind the existing quote access gate (the emailed code). Starting, paying and cancelling need
  an unlocked quote. Admin actions need the admin role.
- **Consent:** to save a card for automatic charges, the client ticks an unticked box: "Charge
  GHS 400 to this card every month until I cancel." The text, the time and the amount are stored
  on the plan. The receipt for each charge says how to cancel.
- **Never charge twice:** every charge uses a Paystack reference derived from the plan and the
  period (for example `mnt-<planId>-<periodNumber>`). A repeat with the same reference is refused
  by Paystack. A plan's period moves forward only on a verified success, and on the plan's own
  etag.
- **No secrets in the browser:** the authorization code is stored server-side only. Only the card
  brand, last 4 digits and expiry reach the client and the tab.
- **Accessibility and design:** WCAG 2.2 AA, design tokens only, 44px targets, checked at 390 and
  1280 in light and dark, as in every PR.
- **Emails:** the existing shell (`api/shared/email/ui.js`) and catalog, with a preview sample for
  each new email.

## What the owner decided

| Decision                                           | Choice                                                                                                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment methods                                    | Card (automatic) or invoice each period (MoMo, card or bank), the client's choice                                                                   |
| Who starts a plan                                  | The client, from the offer email                                                                                                                    |
| Periods                                            | Monthly on every plan; yearly optional, with a small discount                                                                                       |
| Missed payment                                     | Reminders, then stopped after a week                                                                                                                |
| How cards repeat                                   | The site runs the schedule (B)                                                                                                                      |
| Clients who got the old offer                      | None yet (2026-12-05), so no resend is needed                                                                                                       |
| A card Paystack won't charge again                 | The client is told; the plan continues on invoices                                                                                                  |
| A card client pays a missed period by MoMo or bank | Stays on card; the card is tried next period                                                                                                        |
| Switching method                                   | Any time on the plan page; switching to card needs the consent box ticked again (recorded)                                                          |
| Terms                                              | Charged each period until cancelled; cancelling stops future charges; the period already paid, including the rest of a yearly plan, is not refunded |

## Calls left to the builder (marked as such)

- **Data:**
  - Plans go in a new Cosmos container `subscriptions` (partition `/id`).
  - Their payments go in the existing payments container with `kind: "maintenance"`.
  - Each period gets an invoice number from the existing numbering.
- **Plan shape:** each plan gets `monthlyMinor` and optional `yearlyMinor`. Plans saved before this
  change (`priceMinor` and `period`) read as monthly-only or yearly-only, and pick up the new shape
  when edited.
- **Statuses:** `scheduled` (chosen, before the start date), `active`, `overdue`, `stopped`,
  `cancelled`. Cancelling sets `cancelAt`, and the plan becomes `cancelled` at the end of its
  period.
- **Restarting after a stop:** a new plan, starting the day it is chosen.
- **Pending charges:** a card charge Paystack reports as pending is checked again on the next run.
  It counts as missed only when it fails.
- **Expiring cards:** a card past its expiry is not charged. The client gets the missed-payment
  email straight away.
- **Emails:**
  - **to the client:** plan started; pay your first month/year; receipt; invoice; payment missed;
    reminder; plan stopped; plan cancelled;
  - **to the owner:** new plan; payment missed; plan stopped.
- **Terms page:** a short "Maintenance plan terms" page at `/maintenance-terms`, linked beside the
  consent box and from every plan email. The builder drafts it from the terms above. The owner
  approves the wording before release. No card is charged until it is live.
- **Decided while planning PR 2 (owner approved 2026-12-06):**
  - **Storage:** the `portfolio` database is at its 25-container cap and a new database costs
    at least 400 RU/s, so the current plan lives on the quote as `maintenancePlan` and ended
    plans in `pastMaintenancePlans`, not in a `subscriptions` container. One plan per quote at a
    time.
  - **Link:** the plan page is `/plan/<quoteId>?s=<signature>` (signed like invoice pay links
    with `RECEIPT_SIGNING_SECRET`), behind the quote access gate, instead of `/q/:token/plan`: the
    quote token is never stored and every emailed quote link replaces it, so receipts need a link
    that keeps working.
  - **First payment on a later start date:** the plan is `scheduled`; the "Pay your first
    month/year" email on the start date comes with the daily run (PR 3).
  - **Switching method:** with renewals, in PR 3.
  - **References:** a client-started payment uses `<quoteNumber>-M<seq>-<n>-<8 chars>` (a retry
    after an abandoned checkout needs a new reference); a lock per plan period
    (`mperiod:<planId>:<n>`) stops a period being paid twice. Automatic charges in PR 3 use the
    fixed reference.
- **Decided while building PR 3 (owner away, 2026-12-06; builder's calls for her review):**
  - The run is `POST /api/quote-plan-billing`, called by the same workflow after the offers. Each
    open plan gets one step a day: end at `cancelAt`, stop on day 7, remind on days 3 and 6, the
    first-payment email, a card charge, an invoice or a missed payment.
  - An invoice counts as missed the day after its due date. The first period gets the same
    reminders and stop. A declined card isn't retried within the period. Reminder days count from
    the missed email. A charge Paystack has no record of after a day counts as declined.
  - Switching method sends no email; switching to invoices forgets the card; a card plan with no
    card saved is billed like an invoice until a card payment saves one. A missed period paid by
    MoMo or another card leaves the saved card in place.
  - Cancelling an overdue plan ends it at once. A stopped plan forgets its card.
  - Before a card is charged the plan is marked as charging (on its etag); switching to invoices
    waits until that charge settles. A charge Paystack refuses to take (key, rate limit) is tried
    again on later runs, at most 3 times; one still unresolved 3 days after it was sent is called
    missed, and a late success is still recorded (or flagged as a duplicate to refund). A charge
    that was out when the client cancelled is settled before the plan ends, and a success keeps
    the paid period.
- **Decided while building PR 4 (owner away, 2026-12-06; builder's calls for her review):**
  - The tab lists every plan from the quotes (current plans overdue first, then scheduled and
    active by their next date; ended plans apart). Its actions go through `/api/quote-admin`
    behind the admin role, and never return the card authorization.
  - "What happened" is worked out from the plan and its payments; there is no separate event log.
    Reminders sent for a period that was later paid no longer show.
  - **Cancel** follows the client's rules (a paid plan runs to the end of its period; anything
    else ends at once) and emails the client the same cancel email.
  - **Send pay link again** sends the reminder for a missed period, the first-payment email
    before anything is paid, or the invoice for a renewal; it refuses when nothing is due.
  - **Mark paid** records bank, MoMo or cash for the next unpaid period with its reference, takes
    the same period lock as a Paystack payment, sends the receipt, and keeps a card plan on card.
    It waits while the card is being charged for that period.
  - Mark paid marks the plan before the row is written, so the daily run doesn't charge that
    period. If the plan then fails to start, the owner's retry or the next daily run starts it; a
    mark with no row behind it is cleared by the next run, which bills the period as usual.
- **Order of work, as separate PRs:**
  1. plan prices in the editor, the offer email link, and the terms page (draft for her approval);
  2. the plan page and the first payment;
  3. the daily billing run, reminders and stops;
  4. the Maintenance tab.
