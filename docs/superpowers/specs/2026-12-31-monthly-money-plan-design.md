# Monthly money plan (Finance tab)

Status: agreed 2026-12-31, building.

The owner now splits each salary into fixed monthly pots that add up to the
salary exactly. The Finance tab should run on that plan. Today's payday plan
works its amounts out from percentages and spending averages
(`src/utils/finance/plan.ts`). When a money plan covers a month, payday uses
the pots' fixed amounts instead, so Now, Record payday, the cash split and the
payday brief all follow it without being rebuilt.

**Privacy:** this repo is public. Every figure in this spec, the plan, tests
and fixtures is made up. The owner's real salary, pots and balances exist only
in the private `personal.finance` Cosmos container, behind `/api/finance`
(admin only). No demo, screenshot or seed in the repo carries real figures.

## Record

The new kind is `"moneyplan"`, stored with the rest of the ledger. Its id is
`moneyplan-YYYY-MM`. Each plan applies from its starting month until a later
plan starts, like `Budget`. A salary change saves a new plan with a later
start and leaves the old one as it was, so past months stay correct.

```ts
type PotRole =
  | "rent"      // paid into the rent fund (payday line "rent")
  | "emergency" // into the emergency fund until its target (line "savings")
  | "bills"     // light, internet, water (line "bills")
  | "transport" // line "transport"
  | "upkeep"    // market, family, everyday spending (line "upkeep")
  | "personal"  // money for her (line "upkeep")
  | "goal"      // a sinking fund such as skincare and gas (line "setAside")
  | "invest";   // T-bills and the like (lines "shortTerm" / "longTerm")

type PotLocation = "achieve" | "bank" | "cash" | "momo";

interface MoneyPot {
  id: string;            // slug, unique in the plan
  name: string;          // 1–60 chars
  role: PotRole;
  monthlyMinor: number;  // whole pesewas, >= 0
  location: PotLocation;
  fundId: string;        // "" or a fund it is paid into (rent, emergency, goal, invest)
  targetMinor: number;   // 0 = none. Emergency: stop at this balance
  dueDate: string;       // "" or ISO date: when it is spent or due
  everyMonths: number;   // 0 = one-off; 3 = spent every 3 months (dueDate rolls on)
}

interface MoneyPlan extends Stamped {
  kind: "moneyplan";
  startsOn: string;      // "YYYY-MM"
  salaryMinor: number;
  pots: MoneyPot[];      // 1–30; monthly amounts add up to salaryMinor exactly
  raiseRule: { savingsPct: number; livingPct: number; personalPct: number }; // add to 100
  gigRule: { investPct: number }; // 50–100: share of gig money after emergency that is invested
}
```

The server enforces these rules: pot amounts add up to the salary, the
percentages add up to 100, every `fundId` exists, and pot ids are unique
slugs.

- `saveMoneyPlan` follows `saveBudget`'s conflict rules: `expectedUpdatedAt`
  and `expectNew`. Saving the same `startsOn` again replaces that plan.
- `deleteMoneyPlan` removes a plan.
- `list` returns `moneyPlans`.

## Engine (pure, `src/utils/finance/moneyPlan.ts`)

All sums are in pesewas. The AI never computes amounts.

- `activeMoneyPlan(plans, month)` returns the latest plan whose `startsOn` is
  on or before `month`, or null.
- **Payday lines.** With an active plan, `paydayPlan` takes its salary from
  the plan and builds its lines from the pots, grouped by role into the
  existing line keys. Each line keeps a `pots` list of the pots it came from.
  - **Emergency redirect:** an emergency pot whose fund is at or past its
    `targetMinor` adds its monthly amount to the first invest pot. If there is
    no invest pot, it stays in emergency.
  - **Shortfalls:** a rent pot below what rent needs per payday still raises
    the existing `rentLineShortMinor` / `atRisk` warning.
  - **Overrides:** a `PlanMonth` override can still change a month's rent,
    transport, upkeep or savings line, for example the January rent push or a
    higher transport month.
  - **Server copy:** `api/shared/finance/plan.js` keeps its line-for-line
    copy, and the parity tests must still pass.
- `planSummary(plan, data, today)` returns:
  - salary;
  - saved, which is emergency, goal and invest pots, plus rent;
  - costs, which is bills, transport, upkeep and personal;
  - unallocated, which is salary minus all pots and should be 0.
- `potStatus(pot, data, today)` returns:
  - the balance, from the linked fund's ledger balance;
  - the next due date: `dueDate`, rolled forward by `everyMonths` until it is
    today or later. A rent pot uses the rent fund's `targetDate`;
  - the target: `targetMinor`, or for a goal pot
    `monthlyMinor × everyMonths`;
  - `onTrack`: balance plus monthly times the paydays before the due date
    reaches the target;
  - `shortMinor`: how much the pot will be short at the due date.
- `paydayChecklist(plan, month, data)` sorts the pots into three groups:
  - **Move:** pots with a fund, grouped by location (Achieve, bank);
  - **Withdraw in cash:** pots with location `cash`;
  - **Leave in bank or MoMo:** pots with location bank or momo and no fund.
- `raisePreview(plan, newSalaryMinor, yearlyRentRiseMinor)` returns the new
  pots, the steps taken, and the old and new plans side by side:
  1. **Rent step:** add `round(yearlyRentRise / 12)` to the rent pot.
  2. **The rest of the increase:** split `savingsPct`, `livingPct` and
     `personalPct`. Any odd pesewa goes to savings.
     - **Savings** goes to the emergency pot while its fund is below target,
       otherwise to the first invest pot. With neither, it goes to the
       emergency pot.
     - **Living** is spread over the bills, transport and upkeep pots in
       proportion to their current amounts; the remainder goes to the largest
       of them.
     - **Personal** goes to the first personal pot. If there is none, a
       "For you" pot (location bank) is added.
  3. If the new salary is lower than the current one, nothing is cut
     automatically. The preview shows the gap, and she edits the pots.
- `gigSplit(plan, amountMinor, data)` returns a split in this order:
  1. **Emergency:** fill the emergency fund up to its target.
  2. **Invest:** `investPct`% of what is left (at least 50%) goes to the
     first invest pot's fund.
  3. **Rent and you:** what remains is split half to the rent fund and half
     to "you". The odd pesewa goes to rent. "You" stays as cash.

  The calculator lets her raise the invest share for one gig.
  Example with made-up figures: a gig of 8,000, with the emergency fund 1,000
  short and `investPct` at 50:
  - 1,000 to emergency;
  - 3,500 to invest;
  - 1,750 to rent;
  - 1,750 for her.

## Finance tab: new "Plan" view (between Now and Pots)

- **Header figures:** Salary, Saved, Costs, and Without a job. Without a job
  must read 0; any other value is a warning.
- **Pot cards**, one per pot: name, monthly amount, where it sits (Achieve,
  Bank, Cash or MoMo), balance when it has a fund, and the next due date.
  - A short or off-track pot shows "Short by X by <date>".
  - Goal and emergency pots show progress against their target.
  - The rent card shows the rent goal and its renewal.
- **Payday checklist** for the next payday, in its three groups, with the
  amounts.
- **No plan yet:** "Set up your monthly plan" opens the plan drawer. It is
  filled with this starting set of pots, with names and roles only and every
  amount 0:
  - Rent (rent, achieve)
  - Emergency money (emergency, bank)
  - Market (upkeep, cash)
  - Transport (transport, cash)
  - Light (bills, momo)
  - Internet (bills, bank)
  - Skincare (goal, achieve, every 3 months)
  - Gas (goal, achieve, every 3 months)
  - Family and surprises (upkeep, bank)
- **Plan drawer:** edit the salary, the starting month and the pots (add,
  remove, reorder; amount, role, where it sits, fund, target, due date and
  every N months). The running total shows how much is left to place.
  - Save stays disabled until that total is 0.
  - "Save as a new plan from <month>" keeps the old plan.
- **New salary drawer:** enter the new salary, any yearly rent rise and the
  start month. It shows the old and new plans side by side, with the changed
  amounts marked. Save creates a new plan.
- **Gig money drawer:** enter an amount and see the split. The invest share
  can be moved between 50% and 100%. It shows the result only; she records
  the moves herself through Move money.

The design follows the existing Finance look: `ov-panel` cards, `rd-btn`
pills, `CustomSelect`, side drawers, cedis first, figures without commentary,
WCAG 2.2 AA, and both themes.

## Out of scope

- Moving money automatically. The checklist says what to do, and she records
  it as she does today.
- AI changes. The brief already describes the payday lines it is given.
