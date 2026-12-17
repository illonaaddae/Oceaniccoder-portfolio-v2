# Finance brief: "How to buy this"

Draft for Illona's approval, 2026-12-17. She picked option C on 2026-12-16 and approved the
Your banks setting on 2026-12-17.

## Why

The payday brief lists options such as "91-day Treasury bill, 9.86%, Bank of Ghana", with a
Source and a Provider link. It never says what to do next. Illona asked: is Bank of Ghana a bank
I open an account with? Do I register somewhere? It isn't: you buy Treasury bills through your
own bank. The brief should say that and give the steps.

## Goals

- Every option in the brief has a **How to buy this** button that opens a side drawer with the
  steps for that kind of investment.
- The steps are written once, by us, from official pages, and each set shows "Checked <date>"
  with a link to the page it came from.
- Treasury bills, bonds and fixed deposits are shown through **her banks first**, in her order
  (Absa, then GCB), then a short "Any other bank" route.
- Unit trusts, mutual funds and money market funds: the steps to open an account with the fund
  manager named on the option.
- Shares: the steps to open an account with a GSE-licensed broker.
- The AI adds one thing only: the current **minimum amount**, and only when it found that figure
  on the bank's or provider's own website.

## Non-goals

- No new AI call and no new search. The minimum rides on the brief call that already runs.
- No buying from the dashboard. It explains; she buys at the bank.
- No steps for all 22 banks. Named routes for her banks, one general route for the rest.

## Anti-goals

- AI-written steps. Steps change rarely and a wrong step costs money, so they are fixed text we
  checked, not generated text.
- A minimum the AI took from a blog, a news site or a comparison site. Those are dropped.
- Telling her what to buy. The drawer explains how; the brief's options stay what they are.

## Approaches

1. **Fixed guide in the app, AI adds the minimum (picked, her option C).**
2. Fully AI-written steps per option. Rejected: drift, cost, and nothing to check them against.
3. Links to the banks' pages only. Rejected: that is what she has today and it didn't answer her.

## Design

### Where it shows

- A **How to buy this** button on each option card, next to Source and Provider. It opens a
  side drawer (`DetailDrawer`, like the rest of the dashboard) titled "How to buy: <product>".
- Drawer, top to bottom:
  1. One line on what it is and who runs it. For example: "Treasury bills are sold by the
     Government of Ghana. Bank of Ghana runs the sale; you buy through a bank or broker, not at
     Bank of Ghana."
  2. **Minimum**, when the AI found it on the provider's own site: "From GH₵ 1,000, on the
     provider's site" with a Source link and the brief's date. Otherwise the floor from the
     guide, if the guide has one with a source, or nothing. A bank route's own minimum shows in
     that route only when the guide has it from the bank's official page.
  3. **Through Absa**, then **Through GCB**: numbered steps, what to bring, and a "Checked <date>"
     link to that bank's page.
  4. **Any other bank** (collapsed): the general steps.
  5. For a fund or shares: the steps for the fund manager or broker on the option, with its own
     website link.

### Her banks

The repo is public, so her banks are **not** written into code. A new **Your banks** setting in
Brief settings (stored with her plan in Cosmos, private) holds the banks she uses, in order,
picked from the Bank of Ghana list. She sets Absa, then GCB. The drawer shows those banks'
routes first. The same setting later puts her banks at the top of the fund form's "Held at"
list (step 3 of the agreed order).

The guide file holds named routes only for banks we have checked: Absa and GCB to start. A bank
in her list without a named route gets the general steps under its own name.

### The guide

A static module, `src/utils/finance/howToBuy.ts`, keyed by investment kind:

```ts
interface BuyRoute {
  via: string; // institution id, or "any-bank" / "fund-manager" / "broker"
  steps: string[]; // plain, numbered in the drawer
  bring?: string[]; // e.g. Ghana Card, proof of address
  floorGhs?: number; // a published floor, e.g. the Treasury minimum, only with a source
  sourceUrl: string; // the official page the steps came from
  checkedOn: string; // YYYY-MM-DD
}
type HowToBuy = Record<InvestmentKind, { about: string; routes: BuyRoute[] }>;
```

- Text is written from the banks', Bank of Ghana's, SEC's and GSE's own pages, with the date
  checked. Where an official page doesn't say something (a bank's minimum, for example), the
  guide leaves it out rather than citing a third party.
- A route checked more than 180 days ago shows "These steps were checked on <date> and may have
  changed" above its steps.

### The minimum (the AI part)

- The brief's JSON schema gets two optional fields per option: `minimumGhs` and
  `minimumSourceUrl`.
- The server keeps them only if `minimumSourceUrl` is https and its host is the option
  institution's own host (from the list), or a subdomain of it. Anything else is dropped before
  the brief is saved, the same way options outside the list are dropped today.
- Her banks are **never** sent to the AI. Brief settings promises that nothing about where she
  keeps her money goes to OpenAI. So a Treasury bill option's minimum can only come from the
  Treasury entry's own site; what her banks ask comes from the guide, when their official page
  says it.
- The prompt asks for the minimum only from those sites, and says to leave it empty if not found.
- Cost: no change. Same call, same search cap (6), same monthly cap and the `FINANCE_AI` kill
  switch.

## Tests

- Guide: every kind has an `about` and at least one route; every route has an https
  `sourceUrl` and a valid `checkedOn`.
- Drawer: opens from the button, names the product, shows her banks' routes in her order, the
  general route collapsed, the stale-steps line after 180 days, focus returns to the button.
- Server: a minimum from the provider's host or a subdomain is kept; from a third-party host,
  a look-alike host (`absa.com.gh.evil.example`), http, a malformed URL, zero or a negative
  amount it is dropped; the request never contains her banks.
- Your banks: saved with the plan, order kept, only Bank of Ghana banks offered.
- axe at 390 and 1280, light and dark, with the drawer open.

## Decided

- 2026-12-17: a private **Your banks** setting in Brief settings, not her banks named in code.

- 2026-12-17: only her main GCB account (assumed when she replied "OK" without picking; she can
  change it at plan review). The virtual account is not mentioned.

## Left to the builder

- Exact copy for each route, written from the official pages at build time, with dates.
- Whether the drawer's routes are separate sections or one list with headings.
