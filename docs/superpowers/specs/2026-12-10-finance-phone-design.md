# Finance on a phone

Date: 2026-12-10. Small change. The owner asked for the planned phone redesign to be built next
("one after the other") and has handed the design calls to the builder; these are those calls,
for her review on the pull request.

## Why

The 2026-12-06 planner spec says she mostly uses Finance on her phone and lists "the redesign of
the existing Finance views for phones, within the design system" as still to do. An audit at
390px (light and dark) on main at 914b8a6 found:

1. The nine view buttons wrap onto three rows, so about 230px of the first screen is navigation
   before any figure shows.
2. Transactions is a five-column table that scrolls sideways; on a phone the Delete button is off
   screen, and dates read "2026-12-03".
3. Text boxes, dropdowns, date and month pickers are 38px tall, under the 44px tap target.
   (Deferred from PR #316.)
4. The site's floating chat button sits over the last rows of every view.

## Goals

- The first screen on a phone shows the view's content, not three rows of buttons.
- Every Finance control is at least 44px tall.
- Transactions read as a list on a phone, with every action reachable without sideways scrolling.
- Nothing changes on larger screens except taller controls.

## Non-goals

- New views, new data, or a separate phone app.
- Restyling the site-wide chat button or the shared FilterPills used by other admin tabs.

## Approaches considered

- **One scrolling row of view buttons on phones (chosen).** The same pills, in one row that
  scrolls sideways under the heading, with the chosen one kept in view. Small, keeps every view
  one tap away, and keeps the design system's pill look.
- **A bottom tab bar with four views and "More".** Most app-like, but it hides five views behind
  a second tap, clashes with the chat button in the same corner, and is a new pattern the admin
  doesn't use anywhere else.
- **A dropdown of views.** Compact, but every switch takes two taps and you can't see the views
  at a glance.

## Design (builder's calls)

- **Navigation.** A Finance-only `FinanceNav` in a `<nav aria-label="Finance views">`. It keeps
  the pill look and `aria-pressed` buttons. Below `sm` it is one row that scrolls sideways
  (`overflow-x-auto`, no wrap) and bleeds to the screen edges; from `sm` up it wraps as today.
  Every pill is at least 44px tall. When the view changes, the chosen pill scrolls into view
  (instantly when the person prefers reduced motion).
- **Tap targets.** The shared `sm` size of CustomSelect, DatePicker and MonthPicker gets a 44px
  minimum height, and MonthPicker's previous/next buttons a 44px minimum width. Finance text boxes
  get the same minimum. The only other `sm` users are the Analytics expense log and the shared
  admin controls, which gain the same fix.
- **Transactions.** The table becomes a list, like Bills: each row shows what and its details on
  the left, the amount on the right, then the date ("3 Dec") and the Delete button underneath. On
  `sm` and up the row lays out in one line. The Delete button's label keeps the full date.
- **Chat button.** The Finance section gets bottom padding so the last row can scroll clear of
  the floating chat button.

## Left to the builder

Exact spacing, and whether the row's date sits under the name or beside the amount.
