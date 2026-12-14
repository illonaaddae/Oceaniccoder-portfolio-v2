# Dashboard redesign, part 1: the frame and Overview

Approved on 2026-12-13, when Illona answered "all yes" to the five decisions in
`portfolio-plan/component-language/dashboard/plan.html`. The references are in
`…/dashboard/refs/`:

- frame: `shell-1-render`, `shell-2-supabase`
- phone: `mobile-1-x`, `mobile-2-squarespace`, `mobile-3-deel`
- ⌘K: `palette-*`
- Overview: `overview-1-jobber`, `overview-2-bonsai`, `overview-3-hilos`

## Goal

`/admin/dashboard` and `/dashboard` get the redesign's look: its tokens, its fonts (Geist,
Figtree, Geist Mono), white in light mode, navy in dark, and the sun/moon button only. This
part builds:

1. **The frame**, which replaces `Sidebar` and `DashboardHeader`:
   - **Desktop, 1024 px and up:** an icon rail with the six groups, a second column
     listing the open group's items, and a top bar with a ⌘K search button and the
     theme button. The page title is large, in Geist.
   - **Phone, under 1024 px:** a bottom bar with Today, Messages, Bookings, Search and
     More. More opens a sheet with every group. There's no drawer.
   - **Groups:**
     - Today: Overview, Messages, Bookings
     - Clients and money: Client work, Quotes, Invoices, Payments, Maintenance, Emails
     - Site: Projects, Blog, Gallery, Testimonials, Comments, Analytics
     - About page: one item with five tabs (About, Skills, Certifications, Education,
       Journey)
     - Me: Finance, CV
     - System: Storage, Settings
   - **The open tab lives in the URL** (`?tab=quotes`), so reload, Back and links all
     keep it.
   - **⌘K** (Ctrl K on other systems) opens a command menu: go to any tab, switch theme,
     sign out. Arrow keys move, Enter chooses, Escape closes.
   - **Read-only `/dashboard`** keeps hiding the same private tabs as today.
2. **Overview**, which replaces the old stat-card grid:
   - **Admin:** the date heading and a greeting, then:
     - the workflow row: Client work (new briefs) → Quotes (waiting on the client) →
       Invoices (unpaid) → Payments (this month)
     - a "Needs you" list
     - the money strip: outstanding, overdue, paid this month, per currency
     - upcoming bookings beside recent activity
   - **Read-only:** the date heading, the site strip (projects, posts, certifications,
     sessions) and recent site activity. No money, briefs or bookings.
3. **Status tokens** `--ok`, `--warn` and `--danger` in `redesign.css` for both themes.
   They reuse the Tailwind status scale (`success`/`warning`/`error` 700 in light, 400 in
   dark), and the tests check AA contrast against `--bg`.

The other tabs keep their current insides and render inside the new frame. Rebuilding them
comes next, starting with the shared pieces: table, modal, toast and empty state.

## Files

- `src/components/AdminDashboard/shell/`:
  - `nav.ts`: the groups, items, icons and read-only filtering
  - `useTabParam.ts`: keeps the URL in sync
  - `DashShell.tsx`: the rail, column, top bar, bottom bar and More sheet
  - `CommandMenu.tsx`
  - `dash.css`
  - tests next to each
- `src/components/AdminDashboard/tabs/Overview/`:
  - `pipeline.ts`: pure counts and sums
  - `useOverviewData.ts`: parallel fetches, admin only
  - `OverviewToday.tsx`
  - tests
- `index.tsx`: render `DashShell` in place of `Sidebar` and `DashboardHeader`, and wrap
  the page in `.rd.code` with `data-mode` set from the dashboard theme.

## Rules

- Tokens only, WCAG 2.2 AA, 13 px minimum, 44 px targets and visible focus.
- Reduced motion turns movement off.
- Every fetch is parallel, has a timeout and has its own error state.
- Commit and push the branch. No PR until Illona has seen it on localhost.
