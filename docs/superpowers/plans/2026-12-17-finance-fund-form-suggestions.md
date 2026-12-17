# New fund form suggestions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On New fund, the name follows Kind, a purchase goal gets Start from picks (Laptop, Phone, Travel, Car, House), and Held at becomes a dropdown with her banks first plus Somewhere else.

**Architecture:** Fixed data and pure helpers in `tabs/Finance/fundSuggestions.ts`; `FundForm` uses them only when `fund` is undefined. Callers that open a new fund pass the institutions, her banks and the announcer. No API or stored-data change.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, the Finance `ui.tsx` components over `CustomSelect`.

**Spec:** `docs/superpowers/specs/2026-12-17-finance-fund-form-suggestions-design.md`

## Global Constraints

- New fund only. Editing an existing fund looks and behaves exactly as today (Held at stays a text field there).
- No API, type or stored-data change: `Fund.institution` stays the place's name as text.
- Never replace what she typed without asking. Confirm copy: "Replace what you've typed?", description "The form starts again from the pick you chose.", buttons "Replace" / "Keep editing", variant danger, through `useConfirmOrNative`.
- Kind names: wealth "Personal wealth", emergency "Emergency fund", rent "Rent", goal "" (none).
- Car: inflation 14.4, six costs; House: inflation 9.7, ten costs; names, notes and costs copied from PR #319's `goalTemplates.ts`. Laptop, Phone, Travel: name only.
- Held at groups, in order: "Your banks" (her order), then `groupInstitutions` groups without her banks, then "Other" with "Somewhere else". Values are institution names.
- Dashboard rules: tokens only, 13px floor, 44px targets, `Button` and `Select` from `ui.tsx`, axe clean in light and dark, no sideways scroll at 390px.

## Review Focus

1. She types a name, then changes Kind: her name stays (Task 2 test "keeps a typed name when Kind changes").
2. She picks Car, then edits an item, then picks House and presses Keep editing: nothing changes (Task 2 test "keeps her edits when she cancels a new pick").
3. Somewhere else with an empty box saves `institution: ""`, not "Somewhere else" (Task 2 test "saves a typed place from Somewhere else").
4. Her banks appear once, under Your banks, not again under the bank group (Task 1 test "puts her banks first and only once").
5. An own institution she added appears under "Added by you" (Task 1 same test).

---

### Task 1: Suggestion data and Held at groups

**Files:**

- Create: `src/components/AdminDashboard/tabs/Finance/fundSuggestions.ts`
- Test: `src/components/AdminDashboard/tabs/Finance/fundSuggestions.test.ts`

**Interfaces:**

- Produces:
  - `KIND_NAMES: Record<FundGroup, string>`
  - `interface QuickPick { key: "laptop" | "phone" | "travel" | "car" | "house"; label: string; name: string; inflationPct?: number; notes?: string; items?: string[] }`
  - `QUICK_PICKS: QuickPick[]` in order Laptop, Phone, Travel, Car, House
  - `OTHER_PLACE = "__other__"`
  - `heldAtGroups(myBanks: Institution[], institutions: Institution[]): SelectGroup[]`

- [ ] **Step 1: Write the failing tests**: "names each kind" (`KIND_NAMES.emergency === "Emergency fund"`, `KIND_NAMES.goal === ""`); "gives Car and House their costs and rates" (car 6 items, 14.4; house 10 items, 9.7; laptop has no items); "puts her banks first and only once" (groups[0] is "Your banks" with her two in her order; no later group holds their names; an `own: true` institution sits under "Added by you"; last group is "Other" holding `{ value: OTHER_PLACE, label: "Somewhere else" }`); "leaves out Your banks when she has none".
- [ ] **Step 2: Run** `npx vitest run src/components/AdminDashboard/tabs/Finance/fundSuggestions.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** using `groupInstitutions` from `./BriefView`; option `{ value: i.name, label: i.name }`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): suggestion data for the New fund form`.

### Task 2: FundForm suggestions and wiring

**Files:**

- Modify: `src/components/AdminDashboard/tabs/Finance/ui.tsx` (`Select`: optional `groups?: SelectGroup[]`, `searchable?: boolean`; `Button`: optional `pressed?: boolean` → `aria-pressed`)
- Modify: `src/components/AdminDashboard/tabs/Finance/FundForm.tsx`
- Modify: `src/components/AdminDashboard/tabs/Finance/PotsView.tsx` (pass `institutions={state.data.institutions ?? []}`, `myBanks={myBanksOf(state)}`, `announce={state.announce}`)
- Test: `src/components/AdminDashboard/tabs/Finance/FundForm.test.tsx`

**Interfaces:**

- Consumes: Task 1's exports.
- Produces: `FundForm` gains optional props `institutions?: Institution[]`, `myBanks?: Institution[]`, `announce?: (text: string) => void`.

- [ ] **Step 1: Write the failing tests** (new `describe("New fund suggestions")`, `window.confirm` mocked):
  - "fills the name from Kind": choose Kind Emergency fund → Name is "Emergency fund"; then Rent → "Rent".
  - "keeps a typed name when Kind changes": type "Rainy day", choose Rent → "Rainy day".
  - "offers Start from only for a purchase goal": group "Start from" visible on goal, absent on Rent; absent when editing `goal`.
  - "Laptop fills the name only": click Laptop → Name "Laptop", `aria-pressed` true, no items.
  - "Car fills name, inflation, note and six empty costs": Yearly inflation "14.4", six `Item N` fields with the car names, announce called with "Car: 6 costs, 14.4% inflation. Amounts are empty."
  - "asks before replacing typed details": click Car, type in Notes, click House; confirm called with "Replace what you've typed?"; confirm false → still six items and Car pressed.
  - "keeps her edits when she cancels a new pick": as above, Notes text unchanged.
  - "Held at lists her banks first": open Held at → first option is her first bank; choose it; Save → `institution` is that name.
  - "saves a typed place from Somewhere else": choose Somewhere else, a "Place name" field appears; type "Susu"; Save → `institution: "Susu"`; with it empty → `institution: ""`.
  - "editing keeps Held at as text": render with `goal` → `getByLabelText("Held at")` is a textbox.
- [ ] **Step 2: Run** `npx vitest run src/components/AdminDashboard/tabs/Finance/FundForm.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `edited` ref set by any field change after the last pick; Kind change sets name to `KIND_NAMES[next]` only when name is empty or equals `KIND_NAMES[prev]` or the current pick's name. A pick resets name, inflation (or ""), notes (or ""), items (`templateItems` as in #319: empty amounts) and focuses Name. Start from is a `role="group"` labelled by its visible "Start from" text. Held at: `Select` with `heldAtGroups`, `searchable`, plus a `TextField` "Place name" when `OTHER_PLACE` is chosen.
- [ ] **Step 4: Run** the FundForm tests, then `npx vitest run src/components/AdminDashboard/tabs/Finance`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(OC-0): New fund suggests a name, Start from picks and where it's held`.

### Task 3: Ship

- [ ] Full gates: `npm run type-check`, `npm run lint`, `npm run format:check`, `npx vitest run`, `npm run build`.
- [ ] Browser: New fund at 390 and 1280, light and dark, axe 0, no sideways scroll; Tab through Start from and Held at.
- [ ] Pre-PR gate, PR from the template, ask before merging. After it merges, close #319 with a comment pointing to the new PR.
