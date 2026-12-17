# Finance brief "How to buy this" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each option in the payday brief gets a "How to buy this" drawer with checked steps for that kind of investment, her own banks first, plus the minimum amount when the AI found it on the provider's own site.

**Architecture:**

- A private "Your banks" record (`id: "my-banks"`) is stored with the finance ledger in Cosmos and edited in Brief settings. It is never sent to the AI.
- The steps live in a static client module, written from official pages with dates.
- The brief's existing OpenAI call gains two nullable option fields (`minimumGhs`, `minimumSourceUrl`). The server keeps them only when the URL is on the option institution's own host.
- The drawer is a `DetailDrawer` opened from the option card.

**Tech Stack:** React 19, TypeScript, Vite, Vitest + Testing Library; Azure Functions (Node, CommonJS) with Vitest; Cosmos `personal.finance`.

**Spec:** `docs/superpowers/specs/2026-12-17-finance-how-to-buy-design.md`

## Global Constraints

- Her banks are never sent to OpenAI. `buildBriefRequest` keeps its signature and never receives the `my-banks` record.
- No new AI call, no new search. `MAX_SEARCHES` stays 6, and the monthly cap and `FINANCE_AI` kill switch are unchanged.
- The strict JSON schema needs every property in `required`. The new fields are typed `["number", "null"]` and `["string", "null"]`.
- Guide text is written only from official pages:
  - absa.com.gh, gcbbank.com.gh, bog.gov.gh, sec.gov.gh, gse.com.gh, csd.com.gh, or the institution's own site;
  - each route records its `sourceUrl` and the `checkedOn` day it was read;
  - what a page doesn't say is left out, never filled from memory or third-party sites.
- Only her main GCB account. The GCB virtual account is not mentioned anywhere.
- Her bank names are never written in code as "hers". `BANK_ROUTES` is keyed by institution id like any bank.
- Dashboard rules:
  - design tokens only (no raw hex) under `.rd.code`, a 13px text floor, 44px targets;
  - WCAG 2.2 AA;
  - axe in light and dark at 390 and 1280;
  - drawers use `DetailDrawer`, and buttons that open one use the Finance `Button` with `opensDrawer`.
- Commits: `<type>(OC-0): …`. No AI attribution. Never `--no-verify`.

## Review Focus

1. A bank in Your banks that was later removed from the institution list. `list` drops it from `myBanks`, and the drawer never shows a route for a missing bank. Tested in Task 1 and Task 5.
2. Briefs written before this change have no minimum fields. The drawer shows no Minimum line and no "undefined". Tested in Task 5.
3. Your banks is empty. Treasury bill and bond drawers show the general bank route, plus a line pointing to Brief settings. Tested in Task 5.
4. A fixed deposit at a bank that isn't one of hers. The drawer shows only that bank's route, never Absa or GCB steps. Tested in Task 3 and Task 5.
5. A look-alike minimum URL (`https://absa.com.gh.evil.example/…`) on an Absa option is dropped. Tested in Task 2.

---

### Task 1: Your banks on the server

**Files:**

- Modify: `api/finance/actions.js` (new `saveMyBanks`, `list` adds `myBanks`, export)
- Modify: `api/shared/finance/institutions.js` (new `isBank(institution)`, exported)
- Test: `api/finance/finance.test.js` (new `describe("her banks", …)` after "the brief's licensed institutions")

**Interfaces:**

- Produces:
  - action `saveMyBanks` with input `{ bankIds: string[], version }`, returning `{ myBanks: string[] }`;
  - `list` returns `myBanks: string[]`;
  - `I.isBank(i) => boolean`: true when `i.regulator === "BoG"` and `i.kinds.includes("fixed_deposit")` and not `i.kinds.includes("tbill")`.
- Stored doc: `{ id: "my-banks", kind: "my-banks", bankIds: string[] }`, written with `saveSingle` under the version check.

- [ ] **Step 1: Write the failing tests**

```js
describe("her banks", () => {
  const absa = "bog-absa-bank-ghana-ltd";
  const gcb = "bog-gcb-bank-plc";

  it("saves her banks in her order and lists them", async () => {
    const { call } = setup();
    const res = await call({ action: "saveMyBanks", bankIds: [absa, gcb] });
    expect(res.status).toBe(200);
    expect(res.body.myBanks).toEqual([absa, gcb]);
    expect((await call({ action: "list" })).body.myBanks).toEqual([absa, gcb]);
    await call({ action: "saveMyBanks", bankIds: [gcb, absa] });
    expect((await call({ action: "list" })).body.myBanks).toEqual([gcb, absa]);
  });

  it("lists none before she sets any", async () => {
    const { call } = setup();
    expect((await call({ action: "list" })).body.myBanks).toEqual([]);
  });

  it.each([
    [["bog-treasury"], "not a bank"],
    [["sec-petra-securities-limited"], "not BoG"],
    [["nope"], "unknown"],
    [[absa, absa], "duplicate"],
    [
      [
        absa,
        gcb,
        "bog-access-bank-ghana-plc",
        "bog-agricultural-development-bank-plc",
        "bog-bank-of-africa-ghana-limited",
        "bog-consolidated-bank-ghana-limited",
      ],
      "more than 5",
    ],
    ["bog-absa-bank-ghana-ltd", "not an array"],
  ])("refuses %j (%s)", async (bankIds) => {
    const { call } = setup();
    expect((await call({ action: "saveMyBanks", bankIds })).status).toBe(400);
  });

  it("drops a bank she later removed from the list", async () => {
    const { call } = setup();
    await call({ action: "saveMyBanks", bankIds: [absa, gcb] });
    await call({ action: "deleteInstitution", id: gcb });
    expect((await call({ action: "list" })).body.myBanks).toEqual([absa]);
  });

  it("refuses a stale version", async () => {
    const { call } = setup();
    const res = await call({ action: "saveMyBanks", bankIds: [absa], version: '"old"' });
    expect(res.status).toBe(409);
  });
});
```

The six-bank row answers "Choose up to 5 banks.".

- [ ] **Step 2: Run them to verify they fail**

Run: `cd api && npx vitest run finance/finance.test.js -t "her banks"`
Expected: FAIL (unknown action `saveMyBanks` answers 400 or 404; `myBanks` undefined).

- [ ] **Step 3: Implement**
  - `isBank` in `institutions.js`.
  - `saveMyBanks(repo, input, now)` in `actions.js`:
    - read with `readForWrite`;
    - validate against `I.allowList(docs).filter(I.isBank)`;
    - 400 messages: "Choose up to 5 banks.", "Choose each bank once.", "Choose banks from the list.";
    - write with `saveSingle`, passing the existing `my-banks` doc if there is one.
  - In `list`: `myBanks` is the stored `bankIds` filtered to ids still in `allowList(docs)`, or `[]` when there is none.
  - Make sure `byKind` ignores `kind: "my-banks"` (check it doesn't throw or misfile it).

- [ ] **Step 4: Run them to verify they pass**

Run: `cd api && npx vitest run finance/finance.test.js`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add api/finance/actions.js api/shared/finance/institutions.js api/finance/finance.test.js
git commit -m "feat(OC-0): keep her banks, in her order, with the finance ledger"
```

### Task 2: The minimum amount in the brief

**Files:**

- Modify: `api/shared/finance/brief.js` (`SYSTEM`, `SCHEMA`, `checkOption`, new `onOwnSite(url, institutionUrl)`)
- Test: `api/shared/finance/brief.test.js` (`describe("checkBrief")`, `describe("buildBriefRequest")`); `api/finance/finance.test.js` (privacy test in the writeBrief describe)

**Interfaces:**

- Produces: each checked option may carry `minimumGhs: number` and `minimumSourceUrl: string`. Both are present, or both are absent (the server never stores null).
- `onOwnSite(url: string, institutionUrl: string) => boolean`: compares hostnames with a leading `www.` stripped. True when the hosts are equal or the url host ends with `"." + institutionHost`. Both must be https.

- [ ] **Step 1: Write the failing tests** (in `brief.test.js`, reusing that file's option and allow-list fixtures)

```js
it("keeps a minimum found on the provider's own site", () => {
  // institution url https://www.absa.com.gh/
  const o = {
    ...option,
    minimumGhs: 1000,
    minimumSourceUrl: "https://www.absa.com.gh/invest/t-bills",
  };
  expect(checkBrief(answer([o]), allow, today).pots[0].options[0]).toMatchObject({
    minimumGhs: 1000,
    minimumSourceUrl: "https://www.absa.com.gh/invest/t-bills",
  });
});

it.each([
  ["https://absa.com.gh.evil.example/x", 1000],
  ["https://blog.example.com/absa-minimum", 1000],
  ["http://www.absa.com.gh/x", 1000],
  ["not a url", 1000],
  ["https://www.absa.com.gh/x", 0],
  ["https://www.absa.com.gh/x", -5],
  ["https://www.absa.com.gh/x", null],
  [null, 1000],
])("drops a minimum from %s of %s, keeping the option", (minimumSourceUrl, minimumGhs) => {
  const kept = checkBrief(answer([{ ...option, minimumGhs, minimumSourceUrl }]), allow, today)
    .pots[0].options[0];
  expect(kept).toBeDefined();
  expect(kept).not.toHaveProperty("minimumGhs");
  expect(kept).not.toHaveProperty("minimumSourceUrl");
});

it("asks for the minimum as nullable fields the strict schema requires", () => {
  const item = buildBriefRequest(facts, allow, today).text.format.schema.properties.pots.items
    .properties.options.items;
  expect(item.required).toEqual(expect.arrayContaining(["minimumGhs", "minimumSourceUrl"]));
  expect(item.properties.minimumGhs.type).toEqual(["number", "null"]);
  expect(item.properties.minimumSourceUrl.type).toEqual(["string", "null"]);
});
```

In `finance.test.js`, in the writeBrief describe:

```js
it("never tells the AI which banks are hers", async () => {
  const fetch = ai();
  const { call } = setup({ docs: ledger(), fetch, brief: ON });
  await call({ action: "saveMyBanks", bankIds: ["bog-absa-bank-ghana-ltd"] });
  await call({ action: "writeBrief" });
  const [, init] = fetch.mock.calls.find(([url]) => String(url).includes("api.openai.com"));
  expect(init.body).not.toMatch(/my-banks|bankIds|your banks|her bank/i);
});
```

Also add `minimumGhs: null, minimumSourceUrl: null` to the `ai()` stub's options, so the stub matches the schema.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd api && npx vitest run shared/finance/brief.test.js finance/finance.test.js -t "minimum|banks are hers"`
Expected: FAIL (fields missing from the schema; the minimum not kept).

- [ ] **Step 3: Implement**
  - Add the two properties to `SCHEMA` and to `required`.
  - Add one `SYSTEM` rule, verbatim: `"- minimumGhs: the smallest amount in GH₵ the provider says it accepts, with minimumSourceUrl the https page on the provider's own website that says it. If its own site doesn't say, both null."`
  - In `checkOption`: keep both only when `minimumGhs` is a finite number above 0 and below 10,000,000, and `onOwnSite(o.minimumSourceUrl, institution.url)` is true.

- [ ] **Step 4: Run them to verify they pass**

Run: `cd api && npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add api/shared/finance/brief.js api/shared/finance/brief.test.js api/finance/finance.test.js
git commit -m "feat(OC-0): the brief keeps a minimum amount only from the provider's own site"
```

### Task 3: Types, client API and the guide

**Files:**

- Modify: `src/types/finance.ts` (`BriefOption`, `FinanceData`)
- Modify: `src/services/api/finance.ts` (`saveMyBanks`)
- Create: `src/utils/finance/howToBuy.ts`
- Test: `src/utils/finance/howToBuy.test.ts`

**Interfaces:**

- Consumes: Task 1's `saveMyBanks` and `myBanks`; Task 2's option fields.
- Produces:
  - `BriefOption.minimumGhs?: number; minimumSourceUrl?: string`
  - `FinanceData.myBanks?: string[]`
  - `financeApi.saveMyBanks(bankIds: string[], version: Version) => Promise<{ myBanks: string[] }>`
  - From `howToBuy.ts`:

```ts
export type BankKind = "tbill" | "bond" | "fixed_deposit";
export interface BuyRoute {
  title: string; // e.g. "Through Absa Bank Ghana LTD"
  steps: string[];
  bring?: string[];
  floorGhs?: number; // only when sourceUrl states it
  sourceUrl: string;
  checkedOn: string; // YYYY-MM-DD
}
export const HOW_TO_BUY: Record<InvestmentKind, { about: string; general: BuyRoute }>;
export const BANK_ROUTES: Record<string, Partial<Record<BankKind, BuyRoute>>>; // by institution id
export function routesFor(
  option: Pick<BriefOption, "kind" | "institutionId">,
  myBanks: Institution[], // her banks, in her order, already resolved
): { mine: { bank: Institution; route: BuyRoute | null }[]; general: BuyRoute };
export function isStale(checkedOn: string, today: string, days?: number): boolean; // default 180
```

`routesFor` rules:

- Treasury bills and bonds: `mine` is every bank in `myBanks`, in order, with `BANK_ROUTES[bank.id]?.[kind] ?? null`.
- Fixed deposits: `mine` holds the option's own bank, only if it is in `myBanks`. The general route is then that bank's own route.
- Every other kind: `mine` is `[]`.

- [ ] **Step 1: Research the content.** Fetch and read the official pages, and write each route from what the page says, with `checkedOn` set to the day it was read:
  - Absa: Treasury bills and fixed deposits.
  - GCB: Treasury bills and fixed deposits (main account only).
  - Bank of Ghana: the Treasury bill and bond pages (the published floor, if stated).
  - SEC Ghana: investor guidance on opening a collective investment scheme account (unit trusts, mutual funds, money market funds).
  - GSE and CSD: how to buy shares through a licensed broker.

  If a page doesn't cover a kind (Absa bonds, say), leave that route out. Record any gaps in the task report. Never use third-party sites.

- [ ] **Step 2: Write the failing tests**

```ts
it("has an about line and a sourced, dated general route for every kind", () => {
  for (const kind of Object.keys(KIND_LABELS) as InvestmentKind[]) {
    const g = HOW_TO_BUY[kind];
    expect(g.about.length).toBeGreaterThan(0);
    expect(g.general.steps.length).toBeGreaterThan(0);
    expect(g.general.sourceUrl).toMatch(/^https:\/\//);
    expect(g.general.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});
it("dates and sources every bank route", () => {
  /* same checks over BANK_ROUTES */
});
it("never mentions a virtual account", () => {
  expect(JSON.stringify({ HOW_TO_BUY, BANK_ROUTES })).not.toMatch(/virtual/i);
});
it("puts her banks first, in her order, for a Treasury bill", () => {
  const r = routesFor({ kind: "tbill", institutionId: "bog-treasury" }, [gcb, absa]);
  expect(r.mine.map((m) => m.bank.id)).toEqual([gcb.id, absa.id]);
});
it("gives a fixed deposit only its own bank's route", () => {
  const r = routesFor({ kind: "fixed_deposit", institutionId: fidelity.id }, [absa, gcb]);
  expect(r.mine).toEqual([]);
});
it("gives a fund no bank routes", () => {
  expect(routesFor({ kind: "unit_trust", institutionId: "sec-x" }, [absa]).mine).toEqual([]);
});
it("calls steps stale after 180 days", () => {
  expect(isStale("2026-06-19", "2026-12-17")).toBe(true);
  expect(isStale("2026-06-20", "2026-12-17")).toBe(false);
});
```

(`KIND_LABELS` needs moving from `BriefView.tsx` into `howToBuy.ts` and exporting from there; `BriefView` then imports it.)

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/utils/finance/howToBuy.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 4: Implement the types, `saveMyBanks`, and `howToBuy.ts` with the researched content.**

- [ ] **Step 5: Run them to verify they pass**, then `npm run type-check`.

- [ ] **Step 6: Commit**

```bash
git add src/types/finance.ts src/services/api/finance.ts src/utils/finance/howToBuy.ts src/utils/finance/howToBuy.test.ts src/components/AdminDashboard/tabs/Finance/BriefView.tsx
git commit -m "feat(OC-0): how to buy each kind of investment, written from official pages"
```

### Task 4: Your banks in Brief settings

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/Brief/YourBanks.tsx`
- Modify: `src/components/AdminDashboard/tabs/Finance/BriefView.tsx` (`SettingsCard` renders `<YourBanks state={state} />` above the institutions disclosure)
- Test: `src/components/AdminDashboard/tabs/Finance/BriefView.test.tsx` (new `describe("your banks", …)`; mock `saveMyBanks` like `saveInstitution`)

**Interfaces:**

- Consumes:
  - `financeApi.saveMyBanks`;
  - `state.data.myBanks`, `state.data.institutions`;
  - `isBank`-equivalent on the client: regulator `"BoG"`, has `fixed_deposit`, no `tbill`;
  - `state.mutate` and `state.announce`.
- Produces: `YourBanks({ state }: { state: FinanceState })`.

UI:

- A sub-heading "Your banks". The kept privacy sentence stays true, so add nothing to the AI paragraph.
- An ordered list of her banks: name, "Move up" and "Move down" (`Button variant="quiet"`, labels `Move ${name} up` / `Move ${name} down`, the first and last disabled), and "Remove" (`Remove ${name} from your banks`).
- Under it, a `Select` "Add a bank" of the banks not yet chosen, plus an "Add" button.
- Hidden at 5 banks.
- Every change saves at once through `mutate(financeApi.saveMyBanks(next, v))` and announces "Your banks saved".

- [ ] **Step 1: Write the failing tests**
  - "adds Absa then GCB and saves them in that order": select Absa → Add, select GCB → Add; `saveMyBanks` was called last with `[absa, gcb]`.
  - "moves GCB above Absa": with `myBanks: [absa, gcb]`, click "Move GCB Bank Plc up"; called with `[gcb, absa]`; focus stays on that bank's Move up or Move down button.
  - "offers only Bank of Ghana banks": the Add a bank options exclude the Treasury entry and SEC and GSE names.
  - "stops at five": with 5 banks, no "Add a bank" field.
  - "says it stays private": the card's text contains "Never sent to the AI." (exact copy for a line under the Your banks heading).

- [ ] **Step 2: Run them to verify they fail.** `npx vitest run src/components/AdminDashboard/tabs/Finance/BriefView.test.tsx -t "your banks"` → FAIL.

- [ ] **Step 3: Implement `YourBanks.tsx`.** Use `.fin-inst-row` styles for rows; add no new CSS unless needed (tokens only).

- [ ] **Step 4: Run them to verify they pass**, and run the whole Finance folder.

- [ ] **Step 5: Commit**

```bash
git add src/components/AdminDashboard/tabs/Finance/Brief/YourBanks.tsx src/components/AdminDashboard/tabs/Finance/BriefView.tsx src/components/AdminDashboard/tabs/Finance/BriefView.test.tsx
git commit -m "feat(OC-0): Your banks in Brief settings, private and in her order"
```

### Task 5: The "How to buy this" drawer

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/Brief/HowToBuyDrawer.tsx`
- Modify: `BriefView.tsx`:
  - `OptionItem` gets an `onHowToBuy: (o: BriefOption) => void` prop and renders `<Button variant="quiet" opensDrawer onClick={() => onHowToBuy(o)} label={`How to buy ${o.product}`}>How to buy this</Button>` in `.fin-opt-links`;
  - `BriefArticle` holds `const [buying, setBuying] = useState<BriefOption | null>(null)` and renders the drawer.
- Test: `BriefView.test.tsx` (new `describe("how to buy", …)`)

**Interfaces:**

- Consumes: `routesFor`, `isStale`, `HOW_TO_BUY` (Task 3); `state.data.myBanks` resolved against `state.data.institutions` in her order, skipping ids not found; `DetailDrawer`; `OutLink`; `dayLabel`; `cedis`.
- Produces: `HowToBuyDrawer({ option, myBanks, today, onClose }: { option: BriefOption | null; myBanks: Institution[]; today: string; onClose: () => void })`. It is open when `option` is not null.

Drawer content, in order:

- title `How to buy: ${product}`;
- the `about` line;
- the Minimum line:
  - with `minimumGhs`: `From ${cedis(minimumGhs * 100)}, on ${institutionName}'s site` plus `OutLink` "Source";
  - else when `general.floorGhs` is set: `From ${cedis(floorGhs*100)}` with that route's source;
  - else nothing;
- one section per `mine` entry, headed `Through ${bank.name}`:
  - numbered steps, a "Bring" list, and `OutLink` "Checked ${dayLabel(checkedOn)}" to `sourceUrl`;
  - a bank with no route reads "No steps for ${bank.name} yet. Use the general steps below.";
- the general route:
  - a closed `<details>` titled "Any other bank" when `mine` is not empty;
  - open, with its `title` as heading, when `mine` is empty;
- Treasury bill or bond with no banks set: the line "Add your banks in Brief settings to see their steps first.";
- above any route where `isStale(checkedOn, today)`: "These steps were checked on ${dayLabel} and may have changed."

- [ ] **Step 1: Write the failing tests**
  - "opens from the option and names the product": click "How to buy 91-day Treasury bill"; dialog "How to buy: 91-day Treasury bill" is visible.
  - "shows her banks first, in her order": `myBanks: [gcb, absa]`; region headings in order "Through GCB Bank Plc", "Through Absa Bank Ghana LTD"; "Any other bank" summary closed.
  - "shows the minimum from the provider's site": option with `minimumGhs: 1000` → text "From GH₵ 1,000.00, on <name>'s site" and a Source link to `minimumSourceUrl`.
  - "shows no minimum on an older brief": option without the fields → no text matching /^From GH₵/ and no "undefined" anywhere in the dialog.
  - "points to Brief settings when no banks are set": `myBanks: []`, tbill → the exact line above.
  - "skips a bank no longer on the list": `myBanks` holds an id not in institutions → no section for it, no crash.
  - "gives a fixed deposit at another bank only that bank's steps": no "Through Absa" heading.
  - "warns when steps are old": render with `today` 200 days after a route's `checkedOn` (inject `today` through the drawer prop) → the stale line shows.
  - "gives focus back to the button on Escape".

- [ ] **Step 2: Run them to verify they fail.** → FAIL.

- [ ] **Step 3: Implement the drawer and wire it.** `today` comes from the same source `BriefView` already uses for dates (`todayOf()` from `@/utils/finance/ledger`).

- [ ] **Step 4: Run them to verify they pass**, then the full suite: `npx vitest run`.

- [ ] **Step 5: Commit**

```bash
git add src/components/AdminDashboard/tabs/Finance/Brief/HowToBuyDrawer.tsx src/components/AdminDashboard/tabs/Finance/BriefView.tsx src/components/AdminDashboard/tabs/Finance/BriefView.test.tsx
git commit -m "feat(OC-0): How to buy this opens the steps for each brief option"
```

### Task 6: Verify, gate and ship

- [ ] **Step 1: Gates.** Run `npm run type-check`, `npm run lint` (0 errors), `npm run format:check`, `npx vitest run`, `cd api && npx vitest run`, `npm run build`. All pass.
- [ ] **Step 2: Browser.**
  - Add `myBanks` and a brief with a tbill and a fixed-deposit option to the scratch stub (`vite.dash.config.mjs`).
  - Open Brief → How to buy this at 390 and 1280, in light and dark; also Brief settings › Your banks.
  - axe shows 0 violations, there's no horizontal scroll, and focus returns on Escape.
- [ ] **Step 3: Pre-PR gate** (code-reviewer, a11y-architect, security lane: confirm the request body never carries `my-banks`, and the cost lane: no new calls). Fix Critical and Important findings, write the gate file, and open the PR from the template. Merge only after Illona says yes.
