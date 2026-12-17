# Finance: suggestions in the New fund form

Status: approved 2026-12-17 (option A, then the design).

## Why

Adding a fund means typing everything: the name, the place it's held, and for a house or car
every cost. Illona asked for suggestions so a new fund takes a few clicks. No AI: the suggestions
are fixed lists and her own settings.

## What she gets

On **New fund** only (editing an existing fund shows none of this):

1. **Name follows Kind.** Picking a kind fills an empty name: Personal wealth, Emergency fund,
   Rent. If she changes kind again, the name follows only while it is still the one we filled
   in; a name she typed is never replaced. Purchase goal fills nothing (the quick picks do).
2. **Quick picks for a purchase goal:** a "Start from" row of buttons: Laptop, Phone, Travel, Car,
   House.
   - Laptop, Phone and Travel fill the name only.
   - Car and House fill the name, yearly inflation (14.4% and 9.7%), a note on where the rate comes
     from, and their costs as items with empty amounts (six for a car, ten for a house), taken from
     PR #319 and `docs/superpowers/specs/2026-12-09-finance-research.md`.
   - Her own goal: she types a name as today.
   - Pressing a pick after she has typed or changed anything asks "Replace what you've typed?"
     (Keep editing / Replace), as #319 did. The applied pick is announced.
3. **"Held at" becomes a dropdown** (the design-system Select, searchable):
   - **Your banks** first, in her order, from the Your banks setting;
   - then the brief's institution list, grouped by regulator;
   - then **Somewhere else**, which shows a text field for any name (an app, a susu, cash).
   - Nothing chosen stays allowed. An existing fund whose place isn't on the list opens on
     Somewhere else with its text.

## Goals and non-goals

- Goals: fewer keystrokes for a new fund; her banks first; nothing saved until she presses Save.
- Non-goals: AI suggestions; amounts or prices (they stay hers to fill in); mortgage or car-loan
  maths (a later design); changing how funds are stored.
- Anti-goals: overwriting anything she typed without asking; naming her banks in code.

## Constraints

- No API or data change: `Fund.institution` stays the name as text.
- Dashboard rules: tokens only, 13px floor, 44px targets, the Button and Select components, axe
  clean in light and dark, 390px with no sideways scroll.
- PR #319 (and #317 and #318 under it) predate the Finance redesign. #319's template data and
  confirm step are rebuilt here; #319 is closed once this merges. #317 and #318 are not touched.

## Approaches

- **A (picked):** one quick-pick row including Car and House with their costs; #319 folded in.
- B: name-only quick picks now and #319 later. Rejected: two picker rows on one form.

For "Held at": a Select with a "Somewhere else" text field (picked) over a free-text box with
suggestions, because the dashboard uses the design-system Select for every choice and a native
datalist would break that.

## Left to the builder

Where the quick-pick row sits (above Name, as #319 did), the exact announcement text, and focus
after a pick (to Name).
