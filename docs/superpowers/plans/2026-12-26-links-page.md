# Links page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a public link-in-bio page at `/links`, plus a Links tab in the admin dashboard where Illona edits it.

**Architecture:**

- The page content is one JSON value in the `settings` row with key `links_page`.
- The server validates every write to that row in `/api/manage`. It strips hidden sections and items before `/api/data` serves the row.
- The page is a standalone route in `RedesignApp`, outside `CodeLayout`, styled like `QuoteShell`. It reuses the existing message, newsletter, blog and analytics endpoints.
- The dashboard tab reads and writes the row through `manageList` and `manageUpdate`/`manageCreate`.

**Tech Stack:** React 19, TypeScript, Vite, Vitest + Testing Library, Azure Functions (Node, CommonJS), Cosmos DB, react-icons, and one new QR dependency (Task 5).

**Spec:** `docs/superpowers/specs/2026-12-26-links-page-design.md`

## Global Constraints

- Route: `/links`. Canonical URL: `https://oceaniccoder.dev/links`. Title: `Illona Addae · Links`.
- Settings key: `links_page`. Value JSON version: `1`.
- URLs allowed in items: `https:`, `mailto:`, or a site path that starts with a single `/`. Image URLs: `https:` or empty.
- Caps:
  - titles: 80 characters
  - subtitles: 120 characters
  - bio: 400 characters
  - sections: 30
  - items: 50 per section
- No availability or "taking clients" copy anywhere on the page.
- Tokens only. Use `src/redesign/redesign.css` variables (`--bg`, `--surface`, `--text`, `--text-2`, `--line`, `--control-line`, `--accent`, `--btn`, `--btn-text`, `--raised`, `--raised-shadow`). No raw hex in new CSS.
- Fonts: `var(--font-display)` for headings, `var(--font-body)` for text.
- Controls:
  - Buttons on the page use `rd-btn rd-btn-primary` / `rd-btn rd-btn-secondary` where they're pills.
  - Dashboard selects use `CustomSelect` / `SelectField`.
  - Dashboard drawers use `DetailDrawer`.
  - Toasts appear at the top through `useDash().toast`.
- Accessibility:
  - one `h1`
  - 44px minimum targets
  - visible focus
  - `aria-live` for form status
  - `prefers-reduced-motion` turns off lift and scale
- Layout: no horizontal scroll at 390px. The page column is at most 440px wide, centred.
- Copy rules (verbatim from the spec):
  - Subscribe sheet title: "Get my new posts by email". Line: "One email when I publish. Unsubscribe from any email." Success: "You're in. Check your inbox for a welcome email."
  - Message sheet title: "Send me a message". Line: "I'll reply by email." Fields: "Your name", "Your email", "Message". Toast: "Message sent. I'll reply by email." Subject sent to the server: "From my links page".
  - Share sheet title: "Share my links". Line: "Scan, or copy the link". Toast: "Link copied".
  - Save contact downloads `illona-addae.vcf`.
- Commits: `feat(OC-0): …`, with no AI attribution. Run `npm run type-check`, `npm run lint`, `npm run format:check`, `npm test -- --run` and `npm run build` before the PR.

## Review Focus

1. **A visitor must never see a hidden item.** A hidden item or section in the saved row must be absent from `/api/data/settings` output, including when the whole section is hidden but its items are visible. Owner: Task 1.
2. **A hostile or broken URL must never be saved.** `javascript:alert(1)`, ` javascript:` with leading spaces, `JAVASCRIPT:`, `data:text/html,…`, `//evil.com` and `http://` must all be rejected with 400. Owner: Task 1.
3. **The page must never be blank.**
   - If the row is missing, the request fails, or the value isn't valid JSON, the page renders the starting content.
   - If the blog request fails, only the blog block disappears.
   - Owner: Task 4.
4. **A double tap on Send or Subscribe must not post twice.** The button is disabled while the request is in flight. A Turnstile failure shows a worded error and keeps what the visitor typed. Owner: Task 5.
5. **A stale dashboard save must not overwrite newer data.** A save that gets 409 (the row changed meanwhile) shows "This changed meanwhile. Reload and try again." and keeps her edits on screen. Owner: Task 6.

---

### Task 1: Server: store, validate and filter the `links_page` setting

**Files:**

- Create: `api/shared/linksPage.js`, `api/shared/linksPage.test.js`
- Modify:
  - `api/shared/cosmos.js` (`MIGRATED_SETTINGS_KEYS`, line ~86)
  - `api/shared/publicData.js` (`stripPrivate`)
  - `api/manage/index.js` (POST and PATCH branches)
  - `api/manage/manage.test.js` (or the existing manage test file)

**Interfaces:**

- Produces:
  - `LINKS_PAGE_KEY = "links_page"`
  - `validateLinksPage(value: string): object`. Throws `Invalid` (from `api/shared/adminData.js`) with a plain message.
  - `publicLinksPage(value: string): string`. Returns the JSON string with hidden sections and items removed, and `featuredId` cleared if its item was removed. Returns `value` unchanged if it doesn't parse.

- [ ] **Step 1: Write failing tests** in `api/shared/linksPage.test.js` (`// @vitest-environment node`):
  - `validateLinksPage` accepts the starting content. Build it inline: one `section` "Socials" with an `https://www.instagram.com/illonaaddae/` item, one `block` `"blog"`, and `featuredId` pointing at the Instagram item.
  - It rejects each of these with an `Invalid` whose message contains `link`:
    - `"javascript:alert(1)"`
    - `"  javascript:alert(1)"`
    - `"JAVASCRIPT:x"`
    - `"data:text/html,x"`
    - `"//evil.com"`
    - `"http://x.com"`
    - `""`
  - It accepts `"mailto:hello@oceaniccoder.dev"` and `"/about"`.
  - It rejects an 81-character title, a 401-character bio, 31 sections, and a `featuredId` that matches no item.
  - It rejects `imageUrl: "http://x"` and accepts `imageUrl: ""`.
  - `publicLinksPage`:
    - drops an item with `visible:false`;
    - drops a whole section with `visible:false`, even when its items are visible;
    - sets `featuredId` to `null` when the featured item was dropped;
    - returns invalid JSON unchanged.

- [ ] **Step 2: Run** `npx vitest run api/shared/linksPage.test.js`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement `api/shared/linksPage.js`.**
  - URL check: trim the value, then match `/^(https:\/\/[^\s]+|mailto:[^\s]+|\/(?!\/)[^\s]*)$/i`.
  - Parse with `new URL()` for the `https:` case, so `https://` with no host fails.
  - Unknown keys are dropped rather than rejected, so older and newer dashboards can share the row.

- [ ] **Step 4: Wire it in.**
  - Add `"links_page"` to `MIGRATED_SETTINGS_KEYS`.
  - In `stripPrivate`, for `collection === "settings" && row.key === LINKS_PAGE_KEY`, return `{ ...row, value: publicLinksPage(row.value) }`. Do this before the existing `fields`/`omit` logic. Settings has neither today.
  - In `api/manage/index.js`, when `collection === "settings"`:
    - on POST, call `validateLinksPage(doc.value)` if `doc.key === LINKS_PAGE_KEY`;
    - on PATCH, call `validateLinksPage(updated.value)` if `updated.key === LINKS_PAGE_KEY` or `existing.key === LINKS_PAGE_KEY`;
    - also reject a PATCH that changes `key` away from or to `links_page` (`Invalid("key can't be changed")`).

- [ ] **Step 5: Add manage tests**, following the file's existing fake-container pattern:
  - PATCH of a `links_page` row with a `javascript:` URL answers 400.
  - A valid PATCH answers 200.
  - A publicData test: the settings list for `links_page` returns no hidden item.

- [ ] **Step 6: Run** `npx vitest run api/`. Expected: PASS.

- [ ] **Step 7: Commit:**
      `git commit -m "feat(OC-0): store the links page as one checked settings row"`

---

### Task 2: Analytics: the `/links` route and the `link_tap` event

**Files:**

- Modify:
  - `api/shared/analytics/validate.js` (`TRACKED_ROUTES`, `EVENTS`)
  - `src/utils/analytics/routes.ts` (`TRACKED_ROUTES`)
  - `api/shared/analytics/traffic.js` (`INTERACTIONS`, line ~22, if events must be listed there to be counted)
  - `src/components/AdminDashboard/tabs/Traffic/trafficView.ts` (event label)
- Test: the existing `analytics.test.ts` and `api/shared/analytics/*.test.js`

**Interfaces:**

- Produces: event `link_tap` whose prop matches `SLUG` (`/^[a-z0-9_-]{1,40}$/`). The prop is the item id. Counts come back from `/api/insights` as `events[]` entries named `link_tap:<itemId>`.

- [ ] **Step 1: Write failing tests:**
  - The validator accepts `{t:"ev", name:"link_tap", prop:"instagram", path:"/links"}` and rejects the prop `"Insta gram"`.
  - It accepts a page view on `/links`.
  - The existing parity test passes, so both route lists contain `/links`.
- [ ] **Step 2: Run** the analytics tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `"/links"` to both route lists and `link_tap: (prop) => typeof prop === "string" && SLUG.test(prop)` to `EVENTS`. In `trafficView.ts`, label it "Links page tap".
- [ ] **Step 4: Run** the analytics tests. Expected: PASS.
- [ ] **Step 5: Commit:**
      `git commit -m "feat(OC-0): count links page views and taps"`

---

### Task 3: Client model, starting content and reading the row

**Files:**

- Create:
  - `src/redesign/links/model.ts`, `src/redesign/links/model.test.ts`
  - `src/services/api/linksPage.ts`, `src/services/api/linksPage.test.ts`
- Modify (server, header styles added 2026-12-26): `api/shared/linksPage.js`, `api/shared/linksPage.test.js`. `validateLinksPage` keeps `header: { style, photoUrl }` (`style` is `"round"` or `"hero"`; `photoUrl` is `https:` or empty, trimmed; a missing `header` becomes `{ style: "round", photoUrl: "" }`; anything else is `Invalid`). `publicLinksPage` emits `header`.
- Modify: `src/redesign/data.ts`. Add `youtube: "https://www.youtube.com/@iam_illona"` and `tiktok: "https://www.tiktok.com/@illonaaddae"` to `PERSON`.

**Interfaces:**

- Produces, from `model.ts`:
  - `type LinkItem = { id: string; title: string; url: string; subtitle: string; icon?: LinkIcon; imageUrl?: string; size: "full" | "half"; visible: boolean }`
  - `type LinkSection = { id: string; kind: "section"; title: string; visible: boolean; layout: "cards" | "list"; items: LinkItem[] } | { id: string; kind: "block"; block: "message" | "blog" | "website"; title: string; visible: boolean }`
  - `type LinkHeader = { style: "round" | "hero"; photoUrl: string }`
  - `type LinksPage = { version: 1; bio: string; featuredId: string | null; header: LinkHeader; sections: LinkSection[] }`
  - `type LinkIcon` = `"instagram" | "linkedin" | "youtube" | "tiktok" | "github" | "x" | "spotify" | "applemusic" | "mail" | "user" | "pen" | "quote" | "globe" | "link" | "tool"`
  - `DEFAULT_LINKS_PAGE: LinksPage`. The values and order come from the spec's starting content:
    - Socials: Instagram (featured), LinkedIn, YouTube, TikTok, GitHub (half), X (half).
    - Then the `message` block, the `blog` block (title "Latest on my blog"), the `website` block (title "My website"), and More (list: About me `/about`, Write me a brief `/brief`, Kind words `/kind-words`).
    - Item ids are slugs, e.g. `instagram`, `about`.
    - The bio is the approved text: "I build web products end to end, from booking and payments to dashboards. Applied AI student, founder of SLINT Tech."
  - `parseLinksPage(value: string | null | undefined): LinksPage`. Returns `DEFAULT_LINKS_PAGE` when the value is empty, not JSON, or the wrong version. A page with no `header` (or a bad `style`) gets `{ style: "round", photoUrl: "" }`.
  - `DEFAULT_LINKS_PAGE.header` is `{ style: "round", photoUrl: "" }`.
  - `isAllowedLink(url: string): boolean`. Mirrors the server rule, for the dashboard's inline errors.
  - `newId(title: string, taken: Set<string>): string`. Builds a slug of at most 40 characters and appends `-2`, `-3` and so on when the slug is taken.
- Produces, from `linksPage.ts`:
  - `getPublicLinksPage(): Promise<LinksPage>`. Uses `listRows("settings", {where:{key:"links_page"}})` and returns `DEFAULT_LINKS_PAGE` on any error.
  - `getAdminLinksPage(): Promise<{ rowId: string | null; page: LinksPage }>`, through `manageList`.
  - `saveLinksPage(rowId: string | null, page: LinksPage): Promise<string>`. Returns the row id, using `manageCreate` with `{key, value}` or `manageUpdate` with `{value}`.

- [ ] **Step 1: Write failing tests:**
  - `parseLinksPage("")`, `parseLinksPage("{")` and `parseLinksPage('{"version":2}')` all equal `DEFAULT_LINKS_PAGE`.
  - The `DEFAULT_LINKS_PAGE` socials ids, in order, are `["instagram","linkedin","youtube","tiktok","github","x"]`, and `featuredId === "instagram"`.
  - `isAllowedLink` matches the cases in Task 1, step 1.
  - `newId("Instagram", new Set(["instagram"])) === "instagram-2"`.
  - `parseLinksPage` of a valid page without `header` gives `header` `{style:"round",photoUrl:""}`; with `{style:"hero",photoUrl:"https://x.test/p.webp"}` it keeps both.
  - Server (`api/shared/linksPage.test.js`): a missing header is saved as round; `style:"banner"` and `photoUrl:"http://x"` / `"javascript:x"` are rejected; a padded `https:` photoUrl is trimmed; `publicLinksPage` output includes `header`.
  - `getPublicLinksPage` resolves to the default when `listRows` rejects.
- [ ] **Step 2: Run** `npx vitest run src/redesign/links src/services/api/linksPage.test.ts api/shared/linksPage.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit:**
      `git commit -m "feat(OC-0): links page model, starting content and data calls"`

---

### Task 4: The public page: frame, sections, blocks and tap tracking

**Files:**

- Create:
  - `src/redesign/links/LinksPage.tsx`, `LinksPage.test.tsx`
  - `src/redesign/links/LinkCards.tsx`
  - `src/redesign/links/LinkBlocks.tsx` (blog and website blocks; the message block's button only, since its sheet is in Task 5)
  - `src/redesign/links/linkIcons.tsx`
  - `src/redesign/links/links.css`
- Modify:
  - `src/redesign/RedesignApp.tsx` (top-level `<Route path="links">` before the `CodeLayout` route)
  - `src/redesign/RedesignApp.test.tsx` (mock list)
  - `src/redesign/seo.ts` (`PAGES` entry)
  - `public/sitemap.xml` (`<loc>https://oceaniccoder.dev/links</loc>`)

**Interfaces:**

- Consumes:
  - `getPublicLinksPage`, `LinksPage`, `LinkItem` (Task 3)
  - `trackEvent(name, prop)` (`src/utils/analytics/tracker.ts`)
  - `listRows` for blog posts
  - `PROJECTS`, `useShotSrc` (`src/redesign/data.ts`, `shared.tsx`)
  - `ThemeButton({resolved, choose})` (`src/redesign/code/Header.tsx`)
  - `useRdTheme`, `RdModeContext` (`src/redesign/shared.tsx`)
  - `PageMeta`
- Produces:
  - `LinksPage` default export, the route element.
  - `LinkCard({ item, featured, onTap })` and `LinkList({ items, onTap })`. `onTap(id)` calls `trackEvent("link_tap", id)`.
  - Top-bar slots that Task 5 fills: `onSubscribe`, `onShare`, `onMessage`, `onSaveContact` props on an internal `TopBar`/`Footer`.

- [ ] **Step 1: Write failing tests in `LinksPage.test.tsx`** (`HelmetProvider` + `MemoryRouter`, with `getPublicLinksPage` and `listRows` mocked):
  - It renders one `h1` "Illona Addae" and the text "Software engineer · Accra". The role comes from `PERSON.role`, not a literal.
  - The cards appear in default order. The Instagram link has `href="https://www.instagram.com/illonaaddae/"` and `target="_blank"` and `rel` containing `noopener`.
  - Clicking LinkedIn calls `trackEvent` with `("link_tap", "linkedin")`.
  - When `getPublicLinksPage` returns a page whose `More` section has `visible:false`, "About me" is absent.
  - Blog:
    - With a mocked newest post, it shows the post title, which links to `/blog/<slug>`, and an "All posts" link to `/blog`.
    - When `listRows` rejects, the "Latest on my blog" heading is absent and the rest still renders.
  - The website block links to `/` and renders 3 images.
  - No text matching `/taking client|available for/i` appears anywhere.
  - Header styles: with `header.style:"round"` the photo has class `lk-avatar`; with `"hero"` it has class `lk-hero-photo`. Both have `alt="Illona Addae"`. With `photoUrl:""` the `src` is `PERSON.photos.headshot`; with a `photoUrl` set, the `src` is that URL.
- [ ] **Step 2: Run** `npx vitest run src/redesign/links`. Expected: FAIL.
- [ ] **Step 3: Implement the page.**
  - Mirror the `QuoteShell` wrapper: `rd code` class, `data-niche="code"`, `data-mode={resolved}`, `RdModeContext`.
  - Import `redesign.css`, `code/code.css` and `links.css`.
  - Card visuals follow the spec's "Look and feel" section, using tokens.
  - Blog query: `listRows("blog_posts", {orderBy:"publishedAt", dir:"desc", limit:5})`, then the first post with `published !== false`.
    - Before writing it, run `curl -s 'https://oceaniccoder.dev/api/data/blog_posts?orderBy=publishedAt&dir=asc&limit=5'` and check whether the January 2025 sample posts exist.
    - If they do, exclude their slugs in a `SAMPLE_POST_SLUGS` constant and add a test for it.
  - Brand icons come from `react-icons/si`; general icons from `react-icons/lu`.
  - In `@media (prefers-reduced-motion: reduce)`, remove the transforms.
  - Header styles follow the spec's "Header styles" section: the hero photo is edge to edge within the 440px column, the fade reaches the solid page colour before the name's baseline, and role and bio use `--text` on the hero. The floating top-bar buttons get a frosted background from tokens (`color-mix` on `--surface`), no raw hex.
- [ ] **Step 4: Register the route, the SEO page, the sitemap entry and the `RedesignApp.test` mock.**
- [ ] **Step 5: Run** `npx vitest run src/redesign`. Expected: PASS, including the sitemap test.
- [ ] **Step 6: Commit:**
      `git commit -m "feat(OC-0): public links page with socials, blog and website blocks"`

---

### Task 5: Page actions: Subscribe, Send me a message, Share/QR, Save contact

**Files:**

- Create:
  - `src/redesign/links/Sheet.tsx` (bottom sheet: `role="dialog"`, `aria-modal`, focus trap, Escape closes, focus returns to the opener)
  - `src/redesign/links/SubscribeSheet.tsx`
  - `src/redesign/links/MessageSheet.tsx`
  - `src/redesign/links/ShareSheet.tsx`
  - `src/redesign/links/vcard.ts`, `vcard.test.ts`
  - `src/redesign/links/actions.test.tsx`
- Modify:
  - `src/redesign/links/LinksPage.tsx` (wire the props)
  - `package.json` and `package-lock.json` (QR library)

**Interfaces:**

- Consumes:
  - `useTurnstile()` → `{ref, token, error, reset}`
  - `TurnstileSlot({turnstile})`
  - `createMessage({name,email,subject,message}, token)` (`src/services/api/messages.ts`)
  - `postJson(path, body)` (`src/services/api/dataApi.ts`)
- Produces: `buildVCard(): string`. CRLF lines: `BEGIN:VCARD`, `VERSION:3.0`, `N:Addae;Illona;;;`, `FN:Illona Addae`, `TITLE:` + `PERSON.role`, `EMAIL;TYPE=INTERNET:` + `PERSON.email`, `URL:https://oceaniccoder.dev`, `END:VCARD`.

- [ ] **Step 1: Choose the QR library** with the supply-chain-security skill.
  - Candidate: `qrcode-generator` (MIT, no dependencies).
  - Check the npm page and the repo, the install scripts (there must be none), the last publish date and the size.
  - Pin an exact version.
  - If it fails review, write the encoder in `src/redesign/links/qr.ts` from the ISO 18004 byte mode, versions 1–4, level M. That's enough for a 33-character URL.
  - The QR is drawn as an inline SVG in `--text` on `--bg`, with no external request.
- [ ] **Step 2: Write failing tests:**
  - `buildVCard()` equals the exact string above, built from `PERSON`.
  - Subscribe:
    - Clicking the top-bar "Subscribe" opens a dialog named "Get my new posts by email".
    - Submitting `a@b.co` with a mocked Turnstile token calls `postJson("/api/newsletter-signup", {email:"a@b.co", turnstileToken:"tok"})` once, even after two quick clicks.
    - The status region then reads "You're in. Check your inbox for a welcome email."
    - A rejected `postJson` shows an error and keeps `a@b.co` in the field.
  - Message:
    - "Send me a message" opens a dialog.
    - Submitting calls `createMessage` with `subject: "From my links page"`.
    - On success the dialog closes and the "Message sent. I'll reply by email." toast appears in an `aria-live` region.
    - On failure the dialog stays open with the typed text.
  - Share:
    - With `navigator.share` defined, Share calls it with `{url:"https://oceaniccoder.dev/links"}`.
    - With it undefined, the sheet opens with an `<svg>` QR and a Copy button. Copy calls `navigator.clipboard.writeText("https://oceaniccoder.dev/links")` and shows "Link copied".
  - Escape closes any sheet and focus returns to the button that opened it.
- [ ] **Step 3: Run** `npx vitest run src/redesign/links`. Expected: FAIL.
- [ ] **Step 4: Implement** the sheets and the vCard download (Blob, `illona-addae.vcf`). Turnstile mounts only when a sheet with a form opens, so nothing third-party loads with the page.
- [ ] **Step 5: Run** `npx vitest run src/redesign/links`. Expected: PASS.
- [ ] **Step 6: Commit:**
      `git commit -m "feat(OC-0): subscribe, message, share and save contact on the links page"`

---

### Task 6: Dashboard: the Links tab

**Files:**

- Create in `src/components/AdminDashboard/tabs/Links/`:
  - `LinksTab.tsx`, `LinksTab.test.tsx`
  - `useLinksPage.ts`
  - `SectionList.tsx`
  - `ItemDrawer.tsx`, `ItemDrawer.test.tsx`
  - `SourceLinks.tsx`
  - `useLinkTaps.ts`
- Modify (register the tab, as with `cv`):
  - `SidebarParts/types.ts`, `AdminDashboard/types.ts` (`TabType` gets `"links"`)
  - `SidebarParts/tabs.ts` (`allTabs`)
  - `shell/nav.ts` (`NAV_GROUPS`, group `site`, with `one("links","Links",LuLink,"Your link in bio page")`)
  - `TabContentExtra.tsx` (`{activeTab === "links" && !isReadOnly && <LinksTab theme={theme} />}`)
  - `PRIVATE_TABS`
  - Any count asserted in `nav.test.ts`, `shell/DashShell.tsx` or `shell/commands.ts`

**Interfaces:**

- Consumes:
  - `getAdminLinksPage`, `saveLinksPage`, `parseLinksPage`, `isAllowedLink`, `newId`, `DEFAULT_LINKS_PAGE` (Task 3)
  - `DetailDrawer`, `DrawerSection`, `SelectField`/`CustomSelect`, `ImageUpload`, `useDash().toast`, `useConfirmOrNative`
- Produces: `useLinksPage(): { page: LinksPage | null; rowId: string | null; dirty: boolean; saving: boolean; error: string | null; update(fn: (p: LinksPage) => LinksPage): void; save(): Promise<void>; useStarting(): Promise<void> }`

What the tab shows:

1. **Header:** a "Header style" `SelectField` ("Round photo" / "Photo hero"), an `ImageUpload` for the header photo with a small preview, and a "Use my site headshot" button that clears `photoUrl`.
1. **Bio:** a textarea with a 400-character counter.
1. **Sections, in page order:**
   - Each row has the title, a Visible toggle and Up/Down buttons.
   - Block rows say what they show ("Your newest blog post", "Your website, with 3 project pictures", "A form that sends to Messages") and have no item editor.
   - Ordinary sections list their items. Each item row has the title, the destination host, a Visible toggle, Up/Down, Edit, Delete (with confirm) and its 30-day tap count.
   - "Add a link" opens the item drawer.
   - "Add a section" asks for a title and a layout ("Cards" or "List").
1. **Featured:** a `SelectField` "Big dark card" listing all visible items.
1. **Per-platform links:** the six `?utm_source=` links from the spec, each with a Copy button.
1. **Actions:**
   - A sticky Save button (disabled when nothing has changed).
   - "View page", which opens `/links` in a new tab.
   - When there's no row yet, a banner that says "Your page shows the starting links." with a "Use the starting links" button.

- [ ] **Step 1: Write failing tests:**
  - `ItemDrawer`:
    - Entering `javascript:x` in Link shows "Use a link that starts with https://, mailto: or /" and disables Save.
    - `https://www.tiktok.com/@illonaaddae` enables it.
    - The Icon select uses the dashboard select, not a native `<select>`.
    - The Icon select offers "Spotify" and "Apple Music". Pasting an `https://open.spotify.com/playlist/…` or `https://music.apple.com/…` link pre-selects the matching icon.
  - `LinksTab` (service mocked):
    - Toggling "Kind words" off and saving calls `saveLinksPage` with that item `visible:false`.
    - Moving YouTube up puts it before LinkedIn in the saved order.
    - When `saveLinksPage` rejects with a 409-style error, a toast says "This changed meanwhile. Reload and try again." and the unsaved toggle is still shown.
    - With no row, the "Use the starting links" button calls `saveLinksPage(null, DEFAULT_LINKS_PAGE)`.
    - Each per-platform Copy button writes its exact URL (e.g. `https://oceaniccoder.dev/links?utm_source=tiktok`).
  - Choosing "Photo hero" and saving calls `saveLinksPage` with `header.style:"hero"`; "Use my site headshot" saves `photoUrl:""`.
  - `useLinkTaps` maps insights `events` entries `link_tap:<id>` to `{[id]: count}`.
- [ ] **Step 2: Run** `npx vitest run src/components/AdminDashboard/tabs/Links`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Reuse the insights fetch from `tabs/Traffic/useTraffic.ts` for the last 30 days rather than adding an endpoint.
  - Leave-page guard: copy the `beforeunload` pattern from `QuoteEditor.tsx` while the tab is `dirty`.
- [ ] **Step 4: Register the tab.** Fix any count assertions in the nav tests.
- [ ] **Step 5: Run** `npx vitest run src/components/AdminDashboard`. Expected: PASS.
- [ ] **Step 6: Commit:**
      `git commit -m "feat(OC-0): Links tab to edit the links page"`

---

### Task 7: Docs and full verification

**Files:**

- Modify:
  - `CLAUDE.md`: a short "Links page" note in Key Rules. It covers the `links_page` settings row, that it's validated in `/api/manage` and filtered in `/api/data`, and that the database is at 25 containers.
  - `docs/superpowers/specs/2026-12-26-links-page-design.md`: mark it as built.

- [ ] **Step 1: Run** `npm run type-check && npm run lint && npm run format:check && npm test -- --run && npm run build`. Expected: all exit 0.
- [ ] **Step 2: Browser check.** Run `npm run dev` and open `/links`.
  - Check it at 390, 768, 1280 and 1440 px, in light and dark. There must be no horizontal scroll at 390.
  - Tab through every control and confirm focus is visible.
  - Run axe in both themes and fix any serious issues.
  - Save screenshots for the PR.
- [ ] **Step 3: Commit:**
      `git commit -m "docs(OC-0): note how the links page is stored"`
- [ ] **Step 4:** Run the pre-pr-gate skill, then open the PR with the template.
