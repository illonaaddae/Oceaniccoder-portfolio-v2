# Finance: house and car goal templates (short design)

Date: 2026-12-10. Size: a small change (a template picker on New fund; no new
data, no API change).

## Why

The owner's two big goals are a house and a car. A blank "Purchase goal" form
doesn't say what those cost beyond the headline price, so the first target is
usually too low. The research note
(`2026-12-09-finance-research.md`, "How people in Ghana typically get a house"
and "Buying a car") found that a house in Ghana is mostly bought as land and
then built in stages from savings, and that a car costs more than its price
(registration, insurance, roadworthy, and duty and clearing if imported).

## Goals

- On **New fund**, a "Start from" choice: **Blank**, **House**, **Car**.
- Choosing House or Car fills the form as a purchase goal: name, a yearly
  inflation rate, a note on where the rate comes from, and one item per cost
  with **empty amounts**. She fills in her own figures and deletes items she
  doesn't need. Nothing is saved until she presses Save, as today.
- Switching template resets the form to that template; Blank is today's form.

## Non-goals

- Amounts. Prices are hers to decide; the app suggests none.
- The mortgage affordability check and the car cash-versus-loan comparison
  from the research note's item 6. They need new fields and their own design;
  a later PR.
- Changing existing goals.

## Approaches

1. **Prefill the existing form (chosen).** Templates are plain data; the form
   already supports items, inflation and notes, and the user reviews
   everything before saving. Small and reversible.
2. Save a goal straight from a template button. Faster, but saves a goal with
   no amounts and no review.
3. Separate "house" and "car" goal kinds with their own screens. Right for the
   loan and mortgage maths later, too much for a starting checklist.

## Template contents (sources in the research note)

**House** (purchase goal, inflation 9.7):
Land; Site plan and survey; Search, indenture and stamp duty; Land title
registration; Building permit; Foundation; Walls to lintel; Roofing;
Finishing (plaster, floors, doors, windows); Wiring and plumbing.

Note: "Land first, then building in stages, as most homes in Ghana are built.
9.7% is Ghana's housing and utilities inflation for the year to November 2026
(GSS); there is no official house price index, so change it if building costs
rise faster. Delete stages you don't need."

**Car** (purchase goal, inflation 14.4):
Car price; Import duty and clearing (if imported); DVLA registration and
number plates; First year's insurance; Roadworthy and emissions test;
Repairs and servicing buffer.

Note: "14.4% is Ghana's transport inflation for the year to November 2026
(GSS). For an imported car, GRA's duty estimator gives the duty; delete that
item if buying a Ghana-used car."

## Builder's calls

- Templates live in `src/utils/finance/goalTemplates.ts` as data
  (`GOAL_TEMPLATES`), with a test that every template passes the form's own
  limits (name 60, notes 500, at most 30 items, item names 60, inflation 0–30).
- The picker is a row of three toggle buttons (`aria-pressed`, 44px) above the
  form, labelled "Start from". Choosing one remounts the form with that
  template, so focus lands on the Name field, as on opening.
- Priority stays Normal and the target date empty: both are her calls.
