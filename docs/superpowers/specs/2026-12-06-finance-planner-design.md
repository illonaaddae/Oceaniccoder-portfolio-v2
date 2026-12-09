# Finance planner: design

Owner's approach choice: 2026-12-06 (A: grow the existing Finance tab). This document awaits her
approval.

## Intent

The owner wants the admin Finance tab to be her real personal finance manager. It should know
what she earns, tell her on each payday how much goes to rent, transport, upkeep, savings and
investments, and look ahead. Today the tab records funds, budgets, spending and expected income,
but she has to work out every split herself, and it knows nothing about investments.

She lives in Ghana and wants help investing: current options in Ghana with direct links to the
bank, fund or platform, a short opinion on each, something to watch or read (for example a
YouTube session), and the cedi's exchange rates to follow. She'll mostly use it on her phone. A
separate phone app may come later, once this works end to end.

**Success:** on payday she opens Finance on her phone and sees, without doing any sums:

- how this salary is split;
- whether rent is on track for its renewal;
- what to do with any client money that came in;
- a short brief on where to invest each pot right now, with links.

## Goals

- **Salary profile.** Her monthly take-home salary and payday (day of the month). She edits it
  when the salary changes; the plan uses the latest value from the month it applies to.
- **Money in = salary + expected client payments.** Client payments she is expecting count in
  the plan. They are her quote payment stages still due and her sent, unpaid invoices. Each
  expected payment can be pointed at a goal. Example: West Africa Wander's GH₵ 8,000 balance goes
  entirely to rent.
- **Rent goal with a renewal date.** Rent is paid yearly in advance: GH₵ 10,800, renewing in
  February (GH₵ 900 a month). The plan works out what rent still needs after the money pointed at
  it, and takes that from the paydays left before renewal. Example: GH₵ 2,800 short with two
  paydays left is GH₵ 1,400 from each.
- **Payday plan.** Each salary is split in this order:
  1. rent top-up;
  2. transport;
  3. upkeep (living costs);
  4. savings (emergency fund and goals);
  5. investments, split between a **short-term pot** (money she may need within about 2 years)
     and a **long-term pot** (5 years or more).

  She can change any line for the month, and the rest updates.

- **Transport and upkeep come from what she records.** The suggested amounts are the average of
  her recorded spending in those categories over recent months. Until about two months of records
  exist, they start from a rough figure she gives once.
- **Client money as it arrives.** When an expected payment is received:
  - if it is pointed at a goal, it goes there;
  - if not, the app suggests a split across rent top-up, emergency fund, savings and the
    investment pots, which she accepts or changes.
- **A late payment never leaves a goal silently short.** Expected money counts only up to its
  expected date. Once that date passes unpaid, the plan shows that goal as at risk (for example
  "Rent is GH₵ 8,000 short if West Africa Wander doesn't pay by 1 Feb"), and shows what each
  payday would need to cover it from salary instead.
- **The payday brief (AI).** One brief a month, written on payday or when she presses a button.
  It contains:
  - this month's split, in plain words;
  - for each investment pot, current options in Ghana: Treasury bills (91, 182, 364 days),
    fixed deposits, money market funds, bonds, mutual and unit trust funds, Ghana Stock Exchange
    shares. Each option has its rate, the date checked, the source link, a link to the provider
    or platform, and a short opinion on fit;
  - one or two things to learn (a video or article link);
  - a short note on the cedi against the US dollar, pound and euro.
- **Cedi rates.** Today's cedi rates against USD, GBP and EUR, with a small chart of recent
  weeks. This is for learning and following only; there is no trading.
- **Phone first.** The plan, the rent goal and the brief are designed for 390px wide first and
  then for larger screens, as the global rules require. Larger screens add detail; they don't
  just stretch.

## Non-goals

- Trading anything (forex, shares, crypto), or connecting to bank or MoMo accounts. Money moves
  are recorded by hand, as today.
- A separate phone app or site. That is for later; the API should stay usable by one.
- Taxes, payslips, or income other than salary and her client work.
- An "ask anything" AI chat. The owner chose the monthly brief only.
- Live market prices or portfolio tracking of investments she has bought, beyond recording them
  as funds.

## Anti-goals

These would make it a failure even if it worked:

- Rent short at renewal without weeks of warning.
- The brief stating rates or recommendations it can't source, or presenting an opinion as
  certain advice. The brief is labelled as AI-written, every rate shows its source and the date it
  was checked, and it says it is not licensed financial advice.
- Pointing her to an unlicensed platform. The brief only suggests institutions licensed by the
  Bank of Ghana, the SEC Ghana or the NPRA, or the Ghana Stock Exchange.
- Unbounded AI cost. There is a monthly cap and a kill switch.
- Her finances leaking: the data stays admin-only, as today, and secrets stay on the server.

## Constraints

- **Stack:** the existing Finance feature.
  - Front end: `src/components/AdminDashboard/tabs/Finance/*`, `src/services/api/finance.ts`,
    `src/types/finance.ts`.
  - Maths: `src/utils/finance/*`.
  - Server: `api/finance/*`, `api/shared/finance/*`.
  - Storage: the Cosmos `personal` database, `finance` container, partition `/scope`.
- **Money:** Ghana cedis, stored as pesewas, using the existing rules (balances worked out from
  transactions; one version document guards every write).
- **AI:** OpenAI, on the key the site chatbot uses (`OPENAI_API_KEY`), through the Responses
  API with its web search tool so the brief can cite current sources. (Gemini was dropped on
  9 Dec 2026: it hadn't worked for her before.) The pages the AI cites are shown as links, as
  OpenAI asks.
  - The monthly cap is counted atomically on the server, like `CV_DRAFT_DAILY_CAP`.
  - `FINANCE_AI=off` is the kill switch.
  - The brief's prompt carries amounts only: no names, clients, employer or notes.
- **Client payments** come from the quotes and invoices the site already holds (Cosmos
  `portfolio`). They are read on the server only; nothing new is stored there.
- **Admin-only:** the existing `/api/finance*` route rule (admin role) covers any new action.
- **Design:** the project's tokens and components only; WCAG 2.2 AA; 44px targets; checked at
  390, 768, 1280 and 1440 in light and dark.

## Approaches

- **A. Grow the existing Finance tab (chosen).**
  - Adds a salary profile, expected client payments, the payday plan, the brief and cedi rates to
    the funds, budget, spending and Expected features she already uses.
  - **Why:** her rent fund and records carry over, and it works within days, not weeks.
  - **Cost:** it lives inside the portfolio admin until a phone app is built.
- **B. A separate finance app.**
  - **Rejected:** a second deployment, sign-in and data move before it does anything for her.
- **Off-the-shelf budgeting app.**
  - **Rejected:** it wouldn't know her client payments, Ghana's options or her rent cycle.

## What the owner decided

| Decision                               | Choice                                                                                                                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money the plan is built from           | Salary plus expected client payments                                                                                                                                                     |
| West Africa Wander's GH₵ 8,000 balance | Goes entirely to rent (renewal in February, GH₵ 10,800)                                                                                                                                  |
| Client payments not pointed at a goal  | The app suggests a split                                                                                                                                                                 |
| Transport and upkeep amounts           | Suggested from the spending she records                                                                                                                                                  |
| Investing horizon                      | A mix: a short-term pot and a long-term pot                                                                                                                                              |
| How the AI is used                     | A payday brief, once a month                                                                                                                                                             |
| Forex                                  | Learning and following the cedi rates; no trading                                                                                                                                        |
| Approach                               | A, grow the Finance tab                                                                                                                                                                  |
| Savings before investing               | 20% of salary each payday until the emergency fund holds 3 months of living costs (rent share, transport and upkeep), then that 20% goes to investing. Both figures editable in settings |
| What the AI may see                    | Amounts only (salary, pot sizes, rent status); never her name, employer, clients or quote details                                                                                        |

## Left to the builder (mark each call as such)

- How the payday plan is stored. One plan per month, like `budget`, extended or alongside it.
- The suggested split for unassigned client money, and the default share between the two
  investment pots. These are starting percentages she can edit, shown in settings.
- How many months of spending the averages use (proposal: the last 3, ignoring months with no
  records).
- The exchange-rate source: a free, keyless daily source, or the Bank of Ghana's published rate
  if it can be read reliably. Rates are cached once a day.
- The brief's format and storage (kept per month, read-only once written), and the monthly cap
  (proposal: 3 briefs a month, the automatic one plus two by hand).
- How the brief runs on payday: the existing daily GitHub workflow (`CRON_SECRET`) calls a new
  finance step that writes the brief when today is her payday and this month's brief doesn't
  exist yet.
- The redesign of the existing Finance views for phones, within the design system.

## Builder's calls from the design review (2026-12-06, for her review)

- **Client payments.**
  - They are imported into the existing Expected list. There is one list, and each imported
    entry keeps a link to its quote stage or invoice, so it is never added twice.
  - An entry she already typed by hand can be linked to its stage instead of duplicated.
  - Invoices raised for a quote stage are the same money as that stage, so only standalone
    invoices are imported separately.
  - When the site records a payment (Paystack or Mark paid), the entry shows "Paid. Confirm
    received" and she confirms with one tap. Nothing is put into a fund until she confirms.
- **Dates.**
  - A stage that is due takes its due date.
  - A stage with no date yet (a later stage not yet due) is listed but doesn't count in the plan
    until she gives it an expected date or it falls due.
  - West Africa Wander's balance is already due (since 29 Nov 2026), so it counts, and it shows
    as at risk if still unpaid as the renewal nears.
- **USD quotes.** Planned in cedis at the day's cached rate, marked as converted. When received,
  she records the cedis that actually arrived.
- **Licensed institutions only.** The code keeps a list of allowed institutions, seeded from the
  published lists of the Bank of Ghana, SEC Ghana, NPRA and Ghana Stock Exchange, each with its
  official link. The brief only names institutions on the list and drops anything else.
  - The list's date is shown in settings, and she can add to it.
  - It is a starting list for her review, not legal confirmation of anyone's licence.
- **Rent after renewal.** The rent goal is the existing `rent` fund, using its `targetMinor` and
  `targetDate`. Once the renewal is paid, the target date moves a year ahead with the same amount,
  and the app asks her to confirm the new amount, since rent can rise.

## Decided while building PR 1 (for her review)

- **Late client money still counts toward rent.** West Africa Wander's balance (due since 29 Nov)
  stays in the rent plan, but the rent card says "Rent is at risk", names the late payment, and
  shows what each payday would need if it never comes.
- **The plan shows the next payday:** this month's until it has passed, then next month's.
- **A rent renewal date that has passed** asks for the next date on the rent fund, instead of
  asking for the whole rent at once. Rolling the date forward by itself comes in PR 2.
- **Defaults she can change in Plan settings:** payday 25, savings 20%, emergency fund 3 months,
  investing split 50/50 between the short-term and long-term pots, the "Transport" spending
  category for transport (every other category counts as upkeep).
- **Averages:** the last 3 months with any spending before the payday's month; with fewer than 2,
  the rough figures from settings, marked "starting figure".
- **When the salary doesn't cover the lines,** savings shrinks first, then upkeep, then transport;
  rent is never cut, and the shortfall is shown.
- **A fund used in Plan settings** can't be deleted (it can still be archived).

## Decided while building PR 2 (for her review)

- **Which client payments come in:** the unpaid stages of accepted quotes, and sent standalone
  invoices (numbers not starting `Q-`). Stages already paid when this shipped are past income and
  aren't imported.
- **They come in by themselves** when Finance opens and on Refresh. If the site can't be read,
  Finance still loads and says so quietly.
- **Imported entries start pointed at no fund.** She points each one, for example West Africa
  Wander at the Rent fund.
- **Dates:** an imported stage counts from the day it became due; a later stage has no date until
  it falls due. Sync never changes a date or amount she set.
- **USD payments** show the dollar amount and count once she enters the cedis. Converting at the
  day's rate comes with the rates in PR 3.
- **Paid on the site:** the entry says so and shows **Paid. Confirm received**. In cedis and
  pointed at a fund, that is one tap; otherwise it opens the receive form, dated. Until she
  confirms it still counts, and it is never shown as late.
- **A cancelled quote** cancels its imported entries that haven't arrived.
- **Same as…** links an entry she typed by hand to the imported one. Hers keeps its fund, date and
  note, takes the quote's amount (hers, for a USD payment), and the imported entry goes.
- **Known limits of sync:** if she clears the date on an imported entry, the next sync puts the
  due date back; if she sets an entry from a cancelled quote back to expected, the next sync
  cancels it again. Each happens once. Only entries sync brought in can be removed by **Same
  as…**, so one she typed and linked earlier is never deleted by a later link.
- **Invoices follow the Invoices view's balance:** an imported invoice expects what is still owed
  (its total less successful payments in its currency; no currency means cedis). While it is
  unpaid, its amount follows a revised total or a part payment, unless she changed the amount
  herself. A paid invoice is dated by the payment that settled it. Archiving an unpaid invoice
  cancels its entry. A part payment that arrived earlier isn't recorded in Finance by itself; she
  records it if she wants it in her ledger.
- **One tap only when nothing is in doubt:** a cedi payment whose amount is still what the site
  says, pointed at a fund. A USD payment, or an amount she changed, opens the form for what
  arrived.
- **A stage paid before it fell due** counts toward rent from its paid date.
- **One tap is for quote stages only.** An invoice can be revised between checks, so a paid
  invoice opens the receive form with its amount and date filled in, and she confirms what
  arrived. An entry cancelled because its invoice was archived comes back when the invoice is
  restored; one she cancelled herself stays cancelled.

## Decided while building PR 2b (for her review)

- **Suggested split for client money with no fund:** the receive form starts on **Split it
  between funds** when Plan settings are saved. Rent comes first, up to what rent still needs by
  its renewal (nothing while the rent goal needs setting up). Then a share of the rest goes to the
  Emergency fund, no more than it lacks of its target: **Client money: share to the Emergency fund
  (%)** under More settings, 50% unless she changes it. With no single Emergency fund, that share
  is invested too. The rest is invested by the short-term share, the odd pesewa to long-term. A
  pot with no fund is left out, so its part stays as cash. She can change every line; the form
  shows what is kept as cash and refuses a split over what arrived. She can still pick Keep as
  cash or one fund instead.
- **Record rent paid** is on the rent card, and once the renewal date passes the card leads with
  "Rent was due on … Record it as paid." It spends from the Rent fund (category "Rent"), moves the
  renewal a year ahead (29 Feb becomes 28 Feb) and makes next year's rent the target, which she
  confirms (it starts at this year's: rent can rise). One batch. It needs the rent fund chosen in
  Plan settings with a renewal date, and no more than the fund holds; she records the rest from
  cash in Transactions.

## Decided while building PR 3a (for her review)

- **Rate source:** ExchangeRate-API's free daily endpoint, fetched on the server on the first
  Finance load of each UTC day and kept, one record a day. These are mid-market rates, not the
  Bank of Ghana's interbank rate; the card says so and shows the source link its free terms ask
  for. A failed fetch keeps the days already stored, and Finance still loads.
- **History starts the day this shipped.** The chart shows the last 8 weeks of kept days, one
  currency at a time, with a table of the same figures for screen readers.
- **Rates never make a form stale:** they are written outside the ledger version.
- **USD client payments** with no cedis entered count at the latest kept day's rate, rounded
  down to the pesewa, and say which rate. Entering the cedis replaces the estimate. Overview
  shows "US$ 500.00 ≈ GH₵ 5,953.30" instead of GH₵ 0.00.
- **The rates card is on Overview**, after "Expected, not counted yet".

## Decided while building PR 3b (for her review)

- **Rates are dated by the provider's snapshot.** A record's day is when ExchangeRate-API
  published it, and Finance fetches again only after the provider's next update is due (a
  load just after midnight used to keep yesterday's rates under today's date). The chart
  covers 56 calendar days on a time axis.
- **The brief's facts are worked out on the server** with a copy of the payday plan's maths
  (`api/shared/finance/plan.js`), because the payday run has no browser. Every plan in the
  client's tests is worked out both ways and must match.
- **One OpenAI call** (default model `gpt-4.1-mini`, `FINANCE_AI_MODEL` to change it) with web
  search from Ghana (at most 6 searches), a strict JSON schema, at most 4,000 output tokens,
  and `store: false`. The server drops any option from an
  institution not on the list, for a product the list doesn't give that institution, or without
  an https source, a rate between 0 and 100% and a date checked no later than today. Learning
  links must be https.
- **Allow-list seed:** 69 entries (Petra Securities once, under the SEC) checked on 8 Dec 2026 against the Bank of Ghana's bank list
  and Treasury bill page, the SEC Ghana licensee lists (fund managers, unit trusts, mutual
  funds, broker-dealers) and the Ghana Stock Exchange's dealing members. It includes Petra
  Securities (Achieve), Plus Income Fund (DigiSave's fund, Black Star Advisors) and Sentinel
  Ghana Fixed Income Trust. No official page we fetched linked DigiSave Plus to Sentinel. NPRA
  pension managers aren't separate entries; most appear under their SEC fund entries. Sites
  that didn't load were left out. She can remove any entry and add her own in Brief settings.
- **The payday run** is `/api/payday-brief-due` (outside `/api/finance*`, which is admin-only),
  called by a new `payday-brief` job in the daily workflow. It writes only on her payday when
  the month has no brief, after creating a payday marker, so a retry writes nothing. If the AI
  fails, the job fails (GitHub emails her) and she can press Write a brief.
- **Cap:** 3 a calendar month by default, counted before the call; a failed call counts. Two
  presses at once: the second is told a brief is already being written.
- **Provider links come from the list, not the AI.** Each option's provider link is the
  institution's own site as listed (checked for the seed, entered by her for her own), so a
  look-alike site can never appear under a licensed name. The AI still gives the source page
  for each rate. The AI's free text (the split, the fit, the cedi note) is not policed beyond
  length; the prompt tells it to name no one off the list.
- **Her own institutions are sent by name.** The prompt carries the allow-list's names,
  regulators and kinds, including entries she adds, so the brief can suggest them; Brief
  settings says so. Their websites are not sent.
- **A brief is titled by the payday its split is for.** One written after this month's payday
  describes next month's split and says so; the monthly cap still counts by calendar month.
