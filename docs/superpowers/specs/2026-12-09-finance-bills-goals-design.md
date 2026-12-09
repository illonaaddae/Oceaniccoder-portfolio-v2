# Finance part 4: bills, setting money aside, a fuller payday plan and the emergency fund

Owner's ask (9 Dec 2026): know exactly what goes to bills and utilities and what she spends,
save properly towards big goals, and move her money "from zero to higher". She asked for
research first and then said to build the top four items from it: bills and utilities, monthly
saving for irregular costs, the payday plan, and the emergency fund. She left the design calls
to the builder. They are marked **(builder's call)** below so she can correct any of them.

Research used: `docs/superpowers/specs/2026-12-09-finance-research.md`. Each figure there has
its source and date.

## Approaches

- **A. Bills as their own records, feeding the payday plan (chosen).** A bill is a name, an
  amount, and either a due day (fixed bills) or a monthly limit (prepaid top-ups). The plan gets
  a Bills line, and upkeep stops counting bill spending. Paying a bill records an ordinary
  expense, so spending, the averages and the ledger stay one system.
- B. Bills as lines in the existing monthly Budget. This was rejected because budgets don't feed
  the payday plan, and a budget line has no due day or prepaid limit.
- C. Bills as funds. This was rejected because most bills are spent the month they're paid, so a
  fund per bill adds deposits and withdrawals for nothing.

## What gets built

### 1. Bills and utilities (new Bills view)

- **What a bill is:** name, type, amount, due day, the spending category that pays it, and
  whether it's archived.
  - **Fixed** (rent-like monthly bills, subscriptions, internet): the amount and a due day
    (1–31; a shorter month uses its last day).
  - **Prepaid** (ECG prepaid power, water, data, airtime): a monthly limit and no due day. Each
    top-up is logged against it. **(builder's call, from the research: prepaid meters don't fit
    a due date)**
- **The category:** each bill has its own spending category, which is the bill's name unless
  she changes it. Expenses in that category count as paying it.
  - Two active bills can't share a category.
  - A bill can't use the transport category.
- **Status this month:**
  - **Fixed:** Paid (spent ≥ amount), Due on <day>, or Overdue (the due day has passed unpaid).
  - **Prepaid:** "GH₵ X of GH₵ Y used". It warns when over the limit.
- **Record a payment:** opens a short form with the amount filled in (the amount still due, or
  the limit for prepaid) and today's date. Saving records an expense in the bill's category.
  Deleting the expense under Transactions undoes it.
- **Totals:** the month's total for bills, how much is paid so far, and how much is still to pay.
- Archived bills leave the plan and the totals. Deleting a bill never deletes its payments.

### 2. Setting money aside for goals and irregular costs

- Any active **goal** fund gets its own part of a new **Set aside** line in the payday plan:
  - **With a target and a date:** (target − balance) ÷ paydays left before the date, rounded up
    to a whole cedi. This is the rent maths.
  - **With only a monthly amount:** that amount, but never more than the target still needs.
  - Nothing is set aside once the goal is reached, or when its date has passed or comes before
    the next payday.
- This covers irregular costs (insurance, school fees, Christmas, a phone) and big goals (house,
  car) with the same mechanism. Parts are shown soonest date first. **(builder's call)**

### 3. The payday plan gives every cedi a job

- **Order:** rent top-up → bills → transport → upkeep (other living costs) → emergency savings →
  set aside → short-term pot → long-term pot.
- **Upkeep:** the average of recorded spending, leaving out transport and every bill's category,
  so bills aren't counted twice.
- **When the salary falls short:**
  - lines are cut in this order: set aside, then emergency savings, then upkeep, then transport;
  - rent and bills are never cut;
  - what rent, bills, transport and upkeep still lack is the shortfall.
  - The emergency fund comes before goals, as the research recommends. **(builder's call)**
- **Every cedi has a job:** what is left after these lines goes to investing, so the lines
  always add up to the salary.

### 4. The emergency fund in months covered

- **Monthly costs** = rent ÷ 12 + bills + transport + upkeep.
- **Months covered** = the emergency funds' balance ÷ monthly costs, to one decimal, rounded
  down.
- **The Plan shows:**
  - "X months of costs covered", out of her goal (Plan settings: emergency months);
  - the first milestone, 1 month, with how much it still needs. The research found the first
    small cushion gives the biggest relief. **(builder's call)**
- The emergency target uses the new monthly costs, so bills raise it.

## Where it lives

- **Client:**
  - `src/utils/finance/plan.ts` for the plan;
  - `src/utils/finance/bills.ts` for bill status;
  - `src/components/AdminDashboard/tabs/Finance/BillsView.tsx`, a new view placed after Plan.
- **Server:**
  - `api/shared/finance/plan.js` is the brief's copy of the plan, updated to match. The parity
    tests check it.
  - `api/shared/finance/model.js` gets `parseBill`;
  - `api/finance/actions.js` gets `saveBill` and `deleteBill`, and `list` returns `bills`.
- **Storage:** bills are records of kind `bill` in `personal.finance`, under the same ledger
  version as everything else.

## Not in this part (later, from the research's list)

- **Goals that allow for inflation, with a priority order and projected finish dates.**
- **House and car templates.** The house template would follow the research: about 90% of homes
  in Ghana are self-built, usually by buying land and then building in stages. Mortgages exist,
  from 8.4% (National Homeownership Fund) to about 18% at banks, and lenders cover 80–90% of the
  price. **Builder's recommendation, for her to confirm:** plan the house as land first, then
  building stages, each a dated goal. Add a mortgage check later if she wants to compare.
- **A progress page:** net worth over time, savings rate, and months covered over time.

## Decided while building (for her review)

- **Transport and bills don't overlap.** Plan settings refuse a transport category that an
  active bill is paid from, and a bill can't use the transport category. Either way, the same
  spending would count twice.
- **Long bill names:** a bill's category defaults to its name, cut to 40 characters (the most a
  spending category holds), so a long-named bill can still be paid.
- **No double funding:** a goal fund that the plan already pays as the rent fund or an
  investment pot gets nothing under Set aside.
- **Starting upkeep:** while upkeep is still the starting figure, the Bills line reminds her to
  keep bills out of it. The Plan settings hint now says the same.
- **Client money:** the suggested split for client money still goes to rent, the emergency fund
  and the pots, not to goals.
