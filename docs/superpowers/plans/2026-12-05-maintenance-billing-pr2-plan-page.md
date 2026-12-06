# Maintenance billing PR 2: the plan page and the first payment — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client opens "Choose a plan" from the offer email (or the quote page), picks a plan, monthly or yearly, card or invoice, and either pays the first period straight away (when billing starts today) or is told when the first payment email will come; the webhook records the payment and saves a reusable card for PR 3.

**Architecture:** The client's plan is stored on the quote document (`quote.maintenancePlan`), not in a new container, because the `portfolio` database is at its 25-container cap. The plan page has a stable signed link, `/plan/<quoteId>?s=<sig>`, behind the existing quote access gate (emailed code), so every plan email can link to it without rotating the quote token. One new function, `api/quote-plan`, serves the page and its actions; the Paystack webhook gains a `metadata.kind === "maintenance"` branch.

**Tech Stack:** Azure Functions (CommonJS) + Cosmos (`@azure/cosmos`), Paystack Inline v2, React 19 + TS + Vite + Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-05-maintenance-billing-design.md` (approved 2026-12-05). PR 1 merged as #299.

## Rulings this plan makes against the spec (owner to confirm with the plan)

1. **Storage.** Spec (builder's call): new container `subscriptions`. `api/shared/cosmos.js:41-42` says the shared-throughput `portfolio` database holds at most 25 containers and is at 25. A new database costs at least 400 RU/s (a hosted change and a monthly cost: the owner's call). So the current plan lives on the quote as `maintenancePlan`, ended ones in `pastMaintenancePlans`. One plan per quote at a time, which the spec already implies (a restart is a new plan).
2. **Link.** Spec (constraint): `/q/:token/plan`. The plain quote token is never stored (`tokens.js`), and every emailed quote link mints a new one, which kills older links; receipts and invoices in PR 3 must keep a working "manage your plan" link. So the plan page is `/plan/<quoteId>?s=<HMAC>` (signed like invoice pay links, `RECEIPT_SIGNING_SECRET`), still behind the quote access gate. The quote page links to it too.
3. **First payment when the start date is in the future.** Per spec the "Pay your first month/year" email is sent on the start date by the daily job: that email is PR 3. PR 2 records the plan as `scheduled` and tells the client the date. PR 3 must be live before the first scheduled start date (West Africa Wander's free support end).
4. **Switching method** (spec decision) is PR 3, with renewals: switching only matters from the second period.
5. **References.** Spec: `mnt-<planId>-<periodNumber>` "for example", to stop double charges. A client-started payment can be abandoned and retried, and Paystack refuses a reused reference, so client payments use `<quoteNumber>-M<seq>-<n>-<8 chars>` and double payment of a period is stopped by a lock `mperiod:<planRecordId>:<n>` (the stage-lock pattern in `settle.js`). PR 3's automatic charges use the fixed reference.

## Global Constraints

- Stack: Azure Functions (CommonJS) in `api/`, React and TS in `src/`. Paystack via `api/shared/paystack.js` (10 s timeout).
- Amounts are worked out on the server from the stored plan snapshot, in the quote's currency, in minor units. A payment counts only if Paystack's amount and currency match exactly (`S.checkSettlement`).
- Webhook: signature verified as now; new branch `metadata.kind = "maintenance"` beside `"quote"`.
- Kill switch: `MAINTENANCE_BILLING=off` stops sign-ups and payments (choose and pay answer 503); the page still loads and says billing is paused. Unset or `on` is on; any other value is refused and logged once, like `QUOTE_ACCESS_GATE`.
- Client access: the plan page sits behind the quote access gate. Choosing, paying and cancelling need an unlocked quote. Admin preview (`admin=1`) may view, never act.
- Consent: card needs an unticked box the client ticks: `Charge GHS 400.00 to this card every month until I cancel.` (amount from `formatMoney`, `month`/`year`). The text, time and amount are stored on the plan. The box links to `/maintenance-terms`.
- No secrets in the browser: the Paystack `authorization_code` is stored server-side only (`plan.cardAuth`). Only brand, last 4 and expiry reach the client, the admin and emails.
- WCAG 2.2 AA, design tokens only, 44px targets, `aria-live` for async status; check 390 and 1280 in light and dark.
- Emails use `api/shared/email/ui.js`, with a preview sample and a catalog entry for each new email.
- Never `any` without a comment. API calls go through `src/utils/apiUrl.ts`.

## Review Focus

1. Two tabs press "Start plan" at once, or a double click: exactly one plan is stored; the second gets 409 "You already have a plan." (Task 4 test.)
2. The webhook and the page's check both settle the same payment, or the client pays period 1 twice from two tabs: the plan advances once; the second success is `duplicate` and the owner gets a payment-problem email to refund it. (Task 5 test.)
3. The card authorization code never appears in any response (`quote-view`, `quote-admin`, `quote-plan`) or email. (Task 1 and Task 5 tests.)
4. A plan chosen after free support ended starts today and is payable at once; one chosen before is `scheduled` with no pay button and shows the start date. (Task 1 and Task 7 tests.)
5. A USD quote's plan is charged and shown in USD, and a Paystack amount 1 minor unit off is refused. (Task 5 test.)

---

### Task 1: Plan rules (pure)

**Files:**

- Create: `api/shared/quotes/maintenancePlan.js`, `api/shared/quotes/maintenancePlan.test.js`

**Interfaces:**

- Consumes: `M.maintenanceOffer(quote, stages)` → `{launchedAt, freeDays, freeEndsAt, dueAt, sentAt} | null` (model.js); `M.planPrices(p)`; `V.formatMoney(minor, currency)`.
- Produces (all exported):
  - `billingEnabled(env = process.env, logError?) -> boolean` — unset/`""`/`on` true, `off` false, other: log once, throw `HttpError(503, "Maintenance billing is unavailable right now. Please try again later.")`.
  - `isoDay(date: Date) -> "YYYY-MM-DD"` (UTC).
  - `startDate(offer, now: Date) -> "YYYY-MM-DD"` — the later of `isoDay(freeEndsAt)` and today.
  - `periodEnd(startsOn: string, period: "month"|"year", n: number) -> "YYYY-MM-DD"` — the start of period `n+1`: add `n` months (or `12n`), clamping the day to the month's last day (31 Jan + 1 month → 28/29 Feb; the anchor stays the start day, so 31 Jan + 2 months → 31 Mar).
  - `consentText(amountMinor, currency, period) -> string` — `Charge GHS 400.00 to this card every month until I cancel.`
  - `newPlan({quote, offer, choice, now, seq}) -> PlanRecord`, where `choice = {planId, period, method, email}`; status `scheduled`.
  - `chooseError(quote, offer, choice) -> string | null` — messages below.
  - `payable(plan, now) -> boolean` — status `scheduled`, `periodsPaid === 0`, `startsOn <= isoDay(now)`.
  - `paymentReference(quoteNumber, seq, n) -> string` — `${qn}-M${seq}-${n}-${8 chars of REF_ALPHABET}`.
  - `periodInvoiceNumber(quoteNumber, seq, n) -> string` — `${qn}-M${seq}-${n}`.
  - `cardFromTransaction(tx) -> {reusable: boolean, card: {brand, last4, expMonth, expYear} | null, auth: {code, signature, email} | null}` from Paystack's `tx.authorization` (`authorization_code`, `signature`, `reusable`, `card_type`/`brand`, `last4`, `exp_month`, `exp_year`) and `tx.customer.email`; `reusable` true only when `tx.channel === "card"` and `authorization.reusable === true`.
  - `publicPlan(plan) -> object | null` — every field except `cardAuth` and `clientEmail`.
- `PlanRecord`: `{id: "mp-"+newId(), seq, planId, name, period, amountMinor, currency, method: "card"|"invoice", status: "scheduled"|"active"|"cancelled", startsOn, periodsPaid: 0, paidThrough: null, clientEmail, consent: {text, at, amountMinor} | null, card: null, cardAuth: null, cancelAt: null, cancelledAt: null, startedAt: null, note: null, createdAt}`. `amountMinor` is the plan's `monthlyMinor` or `yearlyMinor` at choice time (fixed price).

`chooseError` messages (exact):

- no offer → `Maintenance plans open once your project has launched.`
- a current plan that is `scheduled` or `active` → `You already have a plan. Cancel it first to choose another.`
- unknown `planId` → `Choose one of the plans on your quote.`
- `period` not `month`/`year`, or `year` with `yearlyMinor === null` → `Choose monthly, or yearly where the plan offers it.`
- `method` not `card`/`invoice` → `Choose card or invoice.`
- bad email (quote-pay's `EMAIL_RE`) → `Enter a valid email for your receipts.`
- `method === "card"` and `choice.consent !== true` → `Tick the box to agree to automatic charges.`

- [ ] **Step 1: Write the failing tests** — one `describe` per export. Pin: `periodEnd("2027-01-31","month",1) === "2027-02-28"`, `periodEnd("2027-01-31","month",2) === "2027-03-31"`, `periodEnd("2028-01-31","month",1) === "2028-02-29"`, `periodEnd("2027-01-15","year",1) === "2028-01-15"`; `startDate` with `freeEndsAt` tomorrow → tomorrow, yesterday → today; `consentText(40000,"GHS","month")` exact string above and `(220000,"USD","year")` → `Charge US$2,200.00 to this card every year until I cancel.` (use whatever symbol `formatMoney` gives for USD and assert that); `newPlan` with yearly picks `yearlyMinor`, card stores `consent.text`, invoice stores `consent: null`; each `chooseError` message; `payable` false for a future `startsOn`; `billingEnabled` for `undefined`, `"on"`, `"off"`, `"maybe"` (throws 503, logs once); `cardFromTransaction` on a card tx with `reusable: true`, on `mobile_money`, and on `reusable: false`; `JSON.stringify(publicPlan(plan))` does not contain the auth code.
- [ ] **Step 2: Run** `npx vitest run api/shared/quotes/maintenancePlan.test.js` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `api/shared/quotes/maintenancePlan.js` with the exports above.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): maintenance plan rules: start date, periods, consent and card details`

### Task 2: Store the plan on the quote, and sign the plan link

**Files:**

- Modify: `api/shared/quotes/repo.cosmos.js`, `api/shared/quotes/fakes.js`, `api/shared/quotes/contract.test.js`
- Modify: `api/shared/tokens.js`, `api/shared/tokens.test.js`, `api/shared/quotes/views.js`, `api/shared/quotes/views.test.js`

**Interfaces:**

- Produces:
  - `repo.updateWith(id, decide: (quote) => patch | null) -> Promise<{quote, changed: boolean}>` on both repos, built on `cosmosRows.updateWith` (etag, retries on 412); a `null` patch writes nothing.
  - `signPlan(quoteId, secret)`, `verifyPlan(quoteId, sig, secret)` in tokens.js, via the existing `signLink("plan", …)` / `verifyLink`.
  - `V.planPath(quoteId, secret) -> "/plan/<quoteId>?s=<sig>"` and `V.planUrl(quoteId, secret, base = siteBase())`; both throw when `secret` is missing.
  - `V.clientQuoteView(…)` gains `maintenancePlanPath: string | null`: set when `M.maintenanceOffer(quote, stages)` is non-null and `receiptSecret` is set.

- [ ] **Step 1: Write the failing tests**
  - contract.test (runs on both repos): `updateWith` applies a patch and returns `changed: true`; returns `changed: false` and leaves the row when `decide` returns null; two concurrent `updateWith` calls whose `decide` refuses when `maintenancePlan` exists leave exactly one plan stored (Review Focus 1); `repo.update(id, {title})` after a plan is stored keeps `maintenancePlan` (an admin save never drops it).
  - tokens.test: `verifyPlan(id, signPlan(id, S), S)` true; false for another id, another secret, an invoice signature of the same value.
  - views.test: `planPath` shape; `clientQuoteView` has `maintenancePlanPath` only for a launched quote with plans; `JSON.stringify(clientQuoteView(q))` and `adminQuoteView(q)` with `q.maintenancePlan.cardAuth.code = "AUTH_secret"` do not contain `AUTH_secret`.
- [ ] **Step 2: Run** `npx vitest run api/shared/quotes/contract.test.js api/shared/tokens.test.js api/shared/quotes/views.test.js` — Expected: FAIL on the new tests only.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Add `maintenancePlanPath: string | null`** to `ClientQuote` in `src/types/quote.ts`; `npm run type-check` passes.
- [ ] **Step 6: Commit** `feat(OC-0): keep the client's plan on the quote and sign its plan link`

### Task 3: Plan emails, and "Choose a plan" in the offer email

**Files:**

- Modify: `api/shared/email/quoteEmails.js`, `api/shared/email/quoteEmails.test.js`, `api/shared/quotes/views.js`, `api/shared/quotes/views.test.js`, `api/shared/quotes/notify.js`, `api/shared/quotes/notify.test.js`, `api/shared/email/samples.js`, `api/shared/email/catalog.js`, catalog test

**Interfaces:**

- Consumes: Task 1 `publicPlan`, `periodEnd`; Task 2 `V.planUrl`.
- Produces:
  - `V.maintenanceOfferEmailView(q, stages, {now, whatsapp, planUrl})` gains `planUrl: string | null`.
  - `V.planEmailView(quote, plan, {planUrl, payment?})` → `{clientFirstName, quoteNumber, title, planName, period, amount (formatted), startsOn (formatted "12 January 2027"), nextOn, method, card: {brand, last4} | null, movedToInvoice: boolean, planUrl, termsUrl: base + "/maintenance-terms", reference?, paidAt?}`.
  - Templates in quoteEmails.js: `planScheduled(v)`, `planReceipt(v)`, `planCancelled(v)`, `planNewAlert(v)`, `planPaymentAlert(v)`, each `{subject, html, text}`.
  - notify methods (never throw, `{ok, error}`): `planScheduled(quote, plan)`, `planPaid(quote, plan, payment)` (client receipt + owner alert), `planCancelled(quote, plan)`, `planNew(quote, plan)` (owner). The notifier builds `planUrl` with `V.planUrl(quote.id, receiptSecret)`; with no secret it logs and the email goes without the link.

Copy (exact where quoted):

- Offer email: when `planUrl` is set, the closing line becomes a primary button `Choose a plan` → `planUrl`, then `Questions? Reply to this email` (plus `or message me on WhatsApp` when set). Without `planUrl`, today's reply/WhatsApp text stays.
- `planScheduled` subject `Your ${planName} plan starts on ${startsOn}`; body says the first payment email comes that day, the amount and period, card or invoice, a `Manage your plan` button, and the terms link.
- `planReceipt` subject `Receipt: ${planName} plan, ${amount}`; says what was paid, the period covered, the next date, card ending `last4` when saved, and how to cancel (`Manage your plan` button, terms link). When `movedToInvoice`: `Your bank doesn't allow repeat charges on this card, so I'll email you an invoice before each payment instead.`
- `planCancelled` subject `Your ${planName} plan is cancelled`; says it runs to `paidThrough` (or ended now, when nothing was paid) and that no more charges are made.
- Owner alerts: subject `New maintenance plan: ${clientName}, ${planName}` and `Maintenance payment: ${clientName}, ${amount}`.

- [ ] **Step 1: Write the failing tests** — quoteEmails.test: the offer email with `planUrl` has a `Choose a plan` link to it and keeps the reply line; without `planUrl` it is unchanged; each new template's subject exactly, its `planUrl` and terms links, and `esc` on the plan name (`<b>` comes out escaped); the receipt's `movedToInvoice` sentence; no template's html or text contains a `cardAuth` code given in the plan. notify.test: `planPaid` sends one email to the client and one to `RESEND_TO_EMAIL`; a send failure returns `{ok:false}` without throwing. Catalog test: the five new ids render from their samples.
- [ ] **Step 2: Run** `npx vitest run api/shared/email api/shared/quotes/notify.test.js api/shared/quotes/views.test.js` — Expected: FAIL on the new tests.
- [ ] **Step 3: Implement**, with a sample view for each in `samples.js` (Care, GHS 400.00 monthly, card ending 4081) and catalog entries (`group` clients or admin, `when` in plain words).
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): emails for a chosen, paid and cancelled maintenance plan, and a Choose a plan button`

### Task 4: `api/quote-plan`: the page, choosing and cancelling

**Files:**

- Create: `api/quote-plan/function.json` (anonymous, `get`, `post`), `api/quote-plan/index.js`, `api/quote-plan/quote-plan.test.js`
- Modify: `api/quote-access/index.js` (+ its test)

**Interfaces:**

- Consumes: Tasks 1–3; `A.requireAccess`, `A.adminCheck`; `createServices`; `M.stageStates`, `M.maintenanceOffer`.
- Produces: `createHandler({services, requireAdmin?, env?})`, `module.exports = createHandler({services: createServices})`. Requests carry `id` and `s` (query on GET, body on POST); a bad signature, unknown quote, or a status outside `["sent","accepted","declined","expired"]` → 404 `{error: "This link is no longer active.", inactive: true}`.
  - `GET ?id&s[&admin=1]` → `200 {page}`, `page = {quoteNumber, title, clientName, clientEmail, currency, plans: [{id,name,monthlyMinor,yearlyMinor,includes}], freeEndsAt, startsOn, plan: publicPlan | null, payable: boolean, billing: "on" | "off", consentTexts: {[planId]: {month, year|null}}}`. No offer → 409 with the Task 1 message.
  - `POST {action:"choose", id, s, planId, period, method, email, consent}` → billing off 503 `Plan sign-ups are paused right now. Please try again later.`; `chooseError` → 400 (409 for "You already have a plan"); writes with `repo.updateWith` (the decide re-checks `chooseError` on the fresh quote, moves an ended plan into `pastMaintenancePlans` without its `cardAuth`, `seq` = past count + 1); sends `planNew` to the owner and, when not payable today, `planScheduled` to the client; → `200 {plan: publicPlan, payable}`.
  - `POST {action:"cancel", id, s}` → no current plan or already cancelled → 409 `There is no plan to cancel.`; `periodsPaid === 0` → status `cancelled`, `cancelledAt` now; otherwise `cancelAt = paidThrough` (status stays `active`; PR 3 ends it); sends `planCancelled`; → `200 {plan}`.
  - POST actions run the gate with no admin bypass (`flag = null`, as quote-pay).
- quote-access: the locator accepts `{token}` as now, or `{plan: {id, s}}` (verified with `verifyPlan`, quote found by id, same `VISIBLE` rule), so the plan page can send and check the emailed code.

- [ ] **Step 1: Write the failing tests** (fake repo and locks; unlock cookie from `A.sessionCookie(SECRET, quote, 0, nowMs)` as in quote-pay.test.js): GET with a wrong `s` → 404 inactive; locked → 401 `locked: true`; unlocked → page with both plans and `plan: null`; GET for an unlaunched quote → 409; choose card without consent → 400 exact message; choose with `MAINTENANCE_BILLING=off` → 503 and GET still 200 with `billing: "off"`; choose before free support ends → `scheduled`, `payable: false`, `planScheduled` and `planNew` sent; choose after → `payable: true`, no `planScheduled`; two concurrent chooses → one 200, one 409, one stored plan (Review Focus 1); admin `admin=1` GET works and POST choose with `admin=1` is still gated; cancel before paying → `cancelled`; cancel when `periodsPaid: 1` → `cancelAt === paidThrough`, status `active`; no response body contains a stored `cardAuth.code`. quote-access test: `send` with `{plan:{id,s}}` works with a valid signature and answers inactive with a bad one.
- [ ] **Step 2: Run** `npx vitest run api/quote-plan api/quote-access` — Expected: FAIL (module not found / new cases).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): plan page API: show the plans, choose one and cancel`

### Task 5: Paying the first period, and settling it

**Files:**

- Modify: `api/quote-plan/index.js`, `api/quote-plan/quote-plan.test.js`
- Create: `api/shared/quotes/settleMaintenance.js`, `api/shared/quotes/settleMaintenance.test.js`
- Modify: `api/shared/quotes/service.js` (`handleMaintenanceCharge(reference, services)`), `api/paystack-webhook/index.js`, `api/paystack-webhook/maintenance-branch.test.js` (new, modelled on `quote-branch.test.js`)

**Interfaces:**

- `POST {action:"pay", id, s, email, channel?: "card"|"momo", network?}`:
  - billing off → 503 (Task 4 copy); not `payable` → 409 `This plan has nothing to pay right now.`
  - channel: a card plan always `["card"]`; an invoice plan `card` → `["card"]`, `momo` → `["mobile_money"]` with network checked against `M.MOMO_NETWORKS` (quote-pay's messages).
  - Reuses a pending row for the same plan and period, method and email under 15 minutes old (quote-pay's rule); otherwise creates `payments` row `{kind:"maintenance", quoteId, quoteNumber, planRecordId: plan.id, period: 1, invoiceNumber: periodInvoiceNumber(qn, seq, 1), clientName, clientEmail, amountMinor: plan.amountMinor, amount, currency, method, status:"pending", paystackReference}`.
  - `svc.initialize({email, amountMinor: plan.amountMinor, currency: plan.currency, reference, channels, callbackUrl: base + planPath + "&reference=" + ref, metadata: {kind:"maintenance", quoteNumber, planRecordId, period: 1, cancel_action: base + planPath}})` → `200 {accessCode, authorizationUrl, reference}`; failure → row failed, 502 with quote-pay's message.
- `GET ?id&s&reference` → `{state}` (`paid|pending|failed|duplicate`) via `handleMaintenanceCharge`; the reference must belong to this quote, else 404 `Payment not found.`
- `settleMaintenancePayment({repo, locks, verify, notify, reference, now}) -> {state, payment}`, following `settle.js` step by step: row missing or `kind !== "maintenance"` → `unknown`; row not pending → its status; verify (400/404 → pending); map status; lock `settle:${reference}`; quote missing, or `quote.maintenancePlan.id !== payment.planRecordId` → failed (`Plan changed`); domain mismatch → failed + `paymentProblem`; `checkSettlement` exact amount and currency → else failed + `paymentProblem`; lock `mperiod:${planRecordId}:${period}` taken → `duplicate` + `paymentProblem` (Review Focus 2); record success on the row (`channel`, `method`, `paystackId`, `paidAt`); then `repo.updateWith(quote.id, …)`: status `active`, `periodsPaid: 1`, `startedAt`, `paidThrough = periodEnd(startsOn, period, 1)`; for a card plan, `cardFromTransaction(tx)`: reusable → `card`, `cardAuth`; not reusable → `method: "invoice"`, `note: "Card can't be charged again"` and the receipt's `movedToInvoice`; then `notify.planPaid`. Errors release locks as `settle.js` does.
- Webhook: `metadata.kind === "maintenance"` → `quoteService.handleMaintenanceCharge(reference)`, the same outcomes as the quote branch (`unknown` → bail email; thrown → retry 500), placed before the invoice fall-through.

- [ ] **Step 1: Write the failing tests**
  - settleMaintenance.test: success → plan `active`, `paidThrough` one month on, card saved, `planPaid` called once; `reusable: false` → `method: "invoice"`; a 1-minor-unit short amount → failed + `paymentProblem` (Review Focus 5, with a USD quote); a second success for period 1 under another reference → `duplicate`, plan unchanged, `paymentProblem` (Review Focus 2); settling the same reference twice (webhook then page) → the second returns `paid` without notifying again; `JSON.stringify(result)` without `cardAuth.code`.
  - quote-plan.test (pay): card plan sends `channels: ["card"]` and the exact amount; invoice plan with `momo` and a bad network → 400; not payable → 409; reuse within 15 minutes returns the same reference; GET check returns `paid` after a fake verify success.
  - maintenance-branch.test: a signed `charge.success` with `metadata.kind: "maintenance"` settles the plan and answers 200; an unknown reference answers 200 and emails the owner.
- [ ] **Step 2: Run** `npx vitest run api/shared/quotes/settleMaintenance.test.js api/quote-plan api/paystack-webhook` — Expected: FAIL on the new tests.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command — Expected: PASS, and the existing quote-branch and invoice tests unchanged.
- [ ] **Step 5: Commit** `feat(OC-0): pay a plan's first period and record it from the webhook`

### Task 6: Offer email and quote page link to the plan page

**Files:**

- Modify: `api/shared/quotes/maintenance.js` / `notify.js` (the offer passes `planUrl`), `api/quote-maintenance-due/quote-maintenance-due.test.js`, `src/components/Quote/ProposalSections.tsx`, `src/components/Quote/Maintenance.test.tsx`

**Interfaces:**

- `notify.maintenanceOffer(q, stages)` passes `planUrl: V.planUrl(q.id, receiptSecret)` (null without a secret, logged).
- `<Maintenance quote>` reads `quote.maintenancePlanPath`: when set, the line `You can start a plan after launch.` becomes a link `Choose a plan` (`<Link>`, 44px target) to it; when not set, unchanged. Admin preview (`QuoteClientPreview`) gets `null` and shows no link.

- [ ] **Step 1: Write the failing tests** — the offer email the cron sends contains `/plan/<quoteId>?s=`; Maintenance.test: with `maintenancePlanPath` a link named `Choose a plan` with that href; without it the old line.
- [ ] **Step 2: Run** `npx vitest run api/quote-maintenance-due src/components/Quote/Maintenance.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): link the offer email and the quote page to the plan page`

### Task 7: The plan page

**Files:**

- Create: `src/services/api/maintenancePlan.ts` (+ test), `src/components/MaintenancePlan/MaintenancePlanPage.tsx`, `PlanChooser.tsx`, `PlanStatus.tsx`, `MaintenancePlanPage.test.tsx`, `src/components/Quote/paystackCheckout.ts`
- Modify: `src/components/Quote/CheckoutPage.tsx`, `src/components/Quote/QuoteAccessGate.tsx`, `src/services/api/quotes.ts` (access calls), `src/routes/lazyComponents.ts`, `src/routes/publicRoutes.tsx`, `src/types/quote.ts`

**Interfaces:**

- Service: `fetchPlanPage(ref: PlanRef, {admin?})`, `choosePlan(ref, choice)`, `payPlan(ref, {email, channel?, network?})`, `cancelPlan(ref)`, `checkPlanPayment(ref, reference)`, with `PlanRef = {id: string; s: string}`, errors as `QuoteApiError` (reuse `call`).
- Access: the quote access calls and `LockedQuote` take `access: {token: string} | {plan: PlanRef}` instead of `token` (existing callers pass `{token}`; behaviour unchanged).
- `openPaystack({accessCode, authorizationUrl, onSuccess, onClosed}) -> cleanup`: CheckoutPage's Inline v2 logic (load script, 3 s slow link, 8 s hosted fallback, script failure → hosted page) moved as is; CheckoutPage uses it and its tests pass unchanged.
- Route `/plan/:quoteId` → lazy `MaintenancePlanPage`, `s` and `reference` from the query, wrapped like the `/q/*` routes in `QuoteRouteFallback`.
- Page states: loading skeleton; inactive; locked (`LockedQuote` with `{plan}`); error; billing off notice (`role="status"`); **no plan** → `PlanChooser`: plan radio cards (name, `GHS 400.00 / month`, includes), period radios (yearly only where offered), method radios (`Card, charged automatically` / `Invoice, pay each time`), email (prefilled from the page's `clientEmail`), the consent checkbox for card with the exact `consentTexts` text and a `Plan terms` link to `/maintenance-terms`, button `Start plan`; **scheduled, not payable** → `Your plan starts on 12 January 2027. I'll email you that day to pay your first month.` + `Cancel plan`; **payable** → `Pay GHS 400.00 now` (card plan) or `Pay by card` / `Pay with Mobile Money` (+ network) for invoice; **active** → status, next date, card ending, `Cancel plan` (confirm step `Yes, cancel`); with `?reference=` → poll `checkPlanPayment` every 4 s up to 5 minutes, announcing `Checking your payment…` / `Payment received. Your plan is active.` in an `aria-live="polite"` region, then reload the page.
- Field errors from the API (`fields`) are shown under their control and focused (`useFocusAfterRender` from `Finance/ui.tsx`).

- [ ] **Step 1: Write the failing tests** — service test (URLs, bodies). Page test with the service mocked: chooser shows both plans and hides yearly for a monthly-only plan; `Start plan` with card and the box unticked shows `Tick the box to agree to automatic charges.` without calling the API (client check mirrors the server); the consent label text equals the API's `consentTexts` value; scheduled plan shows the start sentence and no pay button (Review Focus 4); payable card plan's button text `Pay GHS 400.00 now` calls `payPlan` then `openPaystack`; `?reference=` shows `Checking your payment…` then `Payment received. Your plan is active.`; locked renders `LockedQuote`; billing off shows the paused notice and no `Start plan`; one `h1`. CheckoutPage tests unchanged and passing.
- [ ] **Step 2: Run** `npx vitest run src/components/MaintenancePlan src/services/api src/components/Quote` — Expected: FAIL on the new tests.
- [ ] **Step 3: Implement**, design tokens only, 44px targets, radio groups in `fieldset` + `legend`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Browser check** with the dev server and mocked `/api/quote-plan` and `/api/quote-access`: each state at 390 and 1280, light and dark; tab through the chooser; no horizontal scroll at 390.
- [ ] **Step 6: Commit** `feat(OC-0): plan page: choose a plan and pay the first period`

### Task 8: Docs, env and the whole-branch check

**Files:**

- Modify: `CLAUDE.md` (Azure vars table: `MAINTENANCE_BILLING`), `docs/superpowers/specs/2026-12-05-maintenance-billing-design.md` (record rulings 1–5 above under "Calls left to the builder")

- [ ] **Step 1:** Add `MAINTENANCE_BILLING` — `Optional. off pauses plan sign-ups and payments (and, from PR 3, charges, invoices and reminders); unset or on is on; any other value answers 503 and logs once.`
- [ ] **Step 2:** Run `npm run type-check && npm run lint && npm run format:check && npm run build && npx vitest run` — Expected: all pass.
- [ ] **Step 3: Commit** `docs(OC-0): maintenance plan storage, link and kill switch`
