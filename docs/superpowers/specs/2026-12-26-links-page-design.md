# Links page (oceaniccoder.dev/links): design

Date: 2026-12-26 · Status: built (branch `feat/OC-0-links-page`)

## Intent

Illona wants her own "link in bio" page, like the paid Linktree-style tools, but in
her brand, at no cost, and without anyone approving it. It's the one link she puts
in every social profile (Instagram and LinkedIn first). People who tap it should
find her accounts and her website, and save her contact.

It is **not** a second portfolio and **not** a client page. Projects, CV and
booking already live on oceaniccoder.dev; this page points there once.

## Goals

- A public page at `/links` that looks like the rest of oceaniccoder.dev (Code
  world: Geist display, Figtree body, teal scale, white light mode, navy dark mode).
- Her social accounts are the main content, as big tappable cards.
- She runs it herself from a new **Links** tab in the dashboard: add, edit, hide,
  reorder and delete cards, pick which card is the big dark one, and add sections.
- She can add sections later, starting with **My tech setup** (each item has a
  photo, a name and a link to where people can get it).
- She can see how many taps each card gets.
- Share (QR code and copy link) and Save contact (a vCard download).

## Non-goals

- No booking, CV, project pages or testimonials rebuilt here. Each of those is a
  link to the existing page.
- No shop, prices or tip jar. (The newsletter sign-up and message form are in
  scope. They reuse the site's existing endpoints.)
- No follower counts or live feeds from the platforms. That means no API keys and
  no third-party calls.
- No custom themes per visitor; it follows the site's light/dark like every page.

## Anti-goals (it fails if…)

- It reads as "hire me / taking clients". She doesn't want anything that could
  cause trouble at work. **No availability badge, no client call to action at the
  top.**
- Something looks tappable but isn't. Every card and row is a real link or action.
- It looks like a template: a wall of identical pills, emoji labels, gradient
  backgrounds, "Made with …" footers, a fake verified tick.
- It repeats the same destination twice (e.g. a social icon row _and_ social cards).
- It goes against the site's design rules: AA contrast, 44px targets, one h1,
  visible focus, reduced motion respected, no all-caps eyebrow labels.

## Approaches considered

1. **A page on her site plus a Links tab in the dashboard (chosen).** It lives at
   oceaniccoder.dev/links in the existing design system, she edits it herself, and
   it reuses the Cosmos + `/api/data` + `/api/manage` pattern and the first-party
   analytics. Illona picked this.
2. **The same page with links written into code.** It's quicker to build, but
   every change needs a developer. Rejected: she'll update it often.
3. **A separate site** (subdomain or new domain). It needs a second deploy and a
   second copy of the design, and the two drift apart. Recruiters are also better
   sent to her real domain. Rejected.

Two looks were mocked: A, a card stack, and B, bento tiles. She picked the
**card stack**, then had it reworked so socials come first (round 3, approved:
"I think this is clean").

## The page (as approved)

```
┌──────────────────────────────────┐
│ [☾]          [🔔 Subscribe] [⇪] │  theme switch; Subscribe; Share
│              (photo)             │
│           Illona Addae           │  h1
│      Software engineer · Accra   │  PERSON.role · PERSON.city
│  I build web products end to end,│  bio (editable)
│  from booking and payments to    │
│  dashboards. Applied AI student, │
│  founder of SLINT Tech.          │
│ ┌──────────────────────────────┐ │
│ │[IG] Instagram  @illonaaddae ↗│ │  featured card (dark, --btn)
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │[in] LinkedIn  in/illonaaddae↗│ │  card
│ │[▶] YouTube  @iam_illona     ↗│ │  card
│ │[♪] TikTok   @illonaaddae    ↗│ │  card
│ └──────────────────────────────┘ │
│ ┌─────────────┐ ┌─────────────┐  │
│ │ GitHub      │ │ X           │  │  half-width cards
│ └─────────────┘ └─────────────┘  │
│ ┌──────────────────────────────┐ │
│ │[💬] Send me a message       > │ │  opens the message sheet
│ └──────────────────────────────┘ │
│ Latest on my blog     All posts  │  h2 + link to /blog
│ ┌──────────────────────────────┐ │
│ │ [cover image 16:9]           │ │  newest published post
│ │ Opportunities · 6 min read   │ │
│ │ Post title                   │ │
│ │ 13 Dec 2026                  │ │
│ └──────────────────────────────┘ │
│ My website                       │  h2
│ ┌──────────────────────────────┐ │
│ │ [shot][shot][shot]           │ │  three project screenshots
│ │ oceaniccoder.dev             │ │
│ │ My projects, CV, and how to  │ │
│ │ book a call               ↗  │ │
│ └──────────────────────────────┘ │
│ More                             │  h2
│  About me                     >  │  hairline list
│  Write me a brief             >  │
│  Kind words                   >  │
│ [Save contact]   [QR code]       │
│ oceaniccoder.dev · Privacy       │
└──────────────────────────────────┘
```

Starting content:

| Card                 | Link                                     | Line under it  |
| -------------------- | ---------------------------------------- | -------------- |
| Instagram (featured) | https://www.instagram.com/illonaaddae/   | @illonaaddae   |
| LinkedIn             | https://www.linkedin.com/in/illonaaddae/ | in/illonaaddae |
| YouTube              | https://www.youtube.com/@iam_illona      | @iam_illona    |
| TikTok               | https://www.tiktok.com/@illonaaddae      | @illonaaddae   |
| GitHub (half)        | https://github.com/illonaaddae           | illonaaddae    |
| X (half)             | https://x.com/illonaaddae                | @illonaaddae   |

Next comes **Send me a message**, then the newest published blog post (cover,
category, read time, title, date) with an "All posts" link. After those, the
"My website" card points to `/`, and the More list
has `/about`, `/brief` and `/kind-words`. The message form replaces a plain
"Email me" row. The email address is still in the saved contact card.

**Send me a message:** a bottom sheet with Your name, Your email and Message, plus
a Send button.

- It posts to the existing `/api/submit/messages` with a fixed subject, "From my
  links page". The server's field rules, Turnstile check and rate limits apply
  unchanged.
- On success, the sheet closes and a toast says "Message sent. I'll reply by
  email."
- The message lands in the dashboard's Messages tab like any contact message.

**Subscribe (top bar, like Linktree):** a dark "Subscribe" pill with a bell sits
top right, beside Share. Tapping it opens a bottom sheet. The sheet has the title
"Get my new posts by email", the line "One email when I publish. Unsubscribe from
any email.", a Your email field and a Subscribe button. There's no newsletter box
in the page itself. (Round 5 mockup.)

- It posts to the existing `/api/newsletter-signup`. That endpoint already runs
  Turnstile, the per-IP and daily caps, the Resend audience and the welcome email.
- Success replaces the form in the sheet with "You're in. Check your inbox for a
  welcome email." in an `aria-live` region.
- Errors appear in words under the field.
- The privacy page already covers newsletter sign-ups and unsubscribing.

**Blog card:** reads `/api/data/blog_posts` (published only, newest first, limit
1). Without a post, it's hidden. The three January 2025 sample posts must never be
featured. Newest-first keeps them out today, because her real posts are newer. The
builder should check whether those posts still exist and, if so, exclude them
explicitly rather than rely on the date order.

**Turnstile** loads only when the visitor focuses the message form or the
newsletter field, so the page itself stays free of third-party scripts on load.

Look and feel (from the approved mockup):

- Cards: white, a 1px `--line` border and a 20px radius. Icon tiles are 46px with a
  14px radius. Hover darkens the border to `--text` and lifts the card 1px. On
  press, the card scales to 0.97. The featured card uses `--btn`/`--btn-text`.
- Half-width cards stack the icon over the label.
- In the website card, the screenshots come from the site's own project shots.
  Dark mode uses the dark shots where they exist.
- Share opens a bottom sheet with a QR code for `https://oceaniccoder.dev/links`, the
  URL and a Copy button. After copying, a toast at the top says "Link copied".
  The native share sheet (`navigator.share`) is used when the phone has it.
- Save contact downloads `illona-addae.vcf` with her name, title, email and website.
- **Top bar:** the theme switch is on the left; Subscribe and Share are on the
  right. There's no brand wordmark, because the "My website" card and the footer
  link home.
- **Light and dark:** the page opens in the visitor's system theme. The site's
  sun/moon ThemeButton sits top left and switches it. That's
  the same two-way control and the same stored choice as the rest of
  oceaniccoder.dev, with no three-way switch.
  - Dark uses the navy tokens.
  - The featured card inverts to light.
  - Project screenshots switch to their dark versions.
    (Approved from the round 4 mockup.)
- The page keeps the site
  header and footer out: it's a standalone single column (max ~440px, centred on
  wider screens) with only the small brand link at the top.

## The dashboard tab

A new **Links** tab, in the same group as the site's content tabs. It's built from
the dashboard's shared controls (drawers, Select, toasts at the top, rd-btn pills).

- **Profile block:** the bio text. The photo and the name/role come from the site
  (`PERSON`), so the title stays in one place.
- **Sections**, in order:
  - The built-in **Socials** section (no heading on the page).
  - **My website**.
  - **More**.
  - Any sections she adds, such as **My tech setup**.
  - She can add, rename, hide and reorder sections. A section with no visible
    items doesn't show on the page.
- **Items** in a section: title, link, the line under it, an icon (a fixed list of
  platform and general icons) or a photo (upload, for tech setup), a visible toggle,
  and the size (full, half, or featured; only one item can be featured).
  - She can reorder items with up/down buttons. Drag can be added later, but it
    isn't needed for the first version.
- **Taps:** each item shows its tap count for the last 30 days.
- **Per-platform links:** the tab lists the `utm_source` links (see below), each
  with a Copy button.
- **Preview:** a "View page" link opens `/links` in a new tab. No live in-tab
  preview in the first version.

## Header styles (added 2026-12-26)

Illona saw both and wants both, switchable from the dashboard. Light and dark
apply to each, so the page has four looks.

- **Round photo** (`round`, the default): the approved v12 header. A 104px round
  photo, then the name, role and bio, centred.
- **Photo hero** (`hero`): the photo fills the top of the page edge to edge
  (about 440px tall on a phone; on wider screens it stays inside the 440px page
  column), cropped from the top (`object-position: 50% 18%`). It fades into the
  page background. The name sits on the fade; the role and bio sit on the plain
  page background below it. The top bar floats over the photo: the theme and
  Share buttons get a frosted `--surface`-based background so they stay
  visible on any photo.
- **Readable text on the hero (her ask):** in light mode the first mockup looked
  washed out. The fade must reach the solid page colour before the name's
  baseline, the name uses `--text`, and the role and bio use `--text` (not
  `--text-2`) on the hero style. All text must meet AA contrast against what is
  actually behind it, checked with axe in both themes.
- **Photo:** `header.photoUrl` when set, else the site headshot
  (`PERSON.photos.headshot`). The same photo is used for both styles. Its `alt`
  is empty, because the h1 under it already says "Illona Addae".
- **Dashboard:** a Header block above the bio: a "Header style" select (Round
  photo / Photo hero), an upload for the header photo, and "Use my site
  headshot" to clear it.
- Mockup: `links-look-v13-photo-hero.html` (brainstorm scratchpad).

## Playlists

She can add Spotify or Apple Music playlists as ordinary link cards. The icon list
includes Spotify and Apple Music, and pasting one of their links picks the icon
for her. Embedded players (a third-party iframe) are not in this version. They
could come later as a tap-to-load block.

## Data and APIs

**Storage is one settings row, not a new container.** The portfolio Cosmos
database already holds its maximum of 25 containers (see the comment in
`api/shared/cosmos.js`), so `links` can't be a container. The whole page is one
row in `settings`, with key `links_page`. Its `value` is a JSON string:

```
{ version: 1,
  bio: string,
  featuredId: string | null,          // the one item shown as the big dark card
  header: { style: "round" | "hero",  // see "Header styles"; missing = round
            photoUrl: string },       // "" = the site headshot
  sections: [{
    id, kind: "section" | "block",
    block?: "message" | "blog" | "website",   // when kind = "block"
    title: string, visible: boolean,
    layout?: "cards" | "list",        // sections only
    items?: [{ id, title, url, subtitle, icon?, imageUrl?,
               size: "full" | "half", visible: boolean }]
  }] }
```

- **Public read:** add `links_page` to `MIGRATED_SETTINGS_KEYS`, so it comes
  through `/api/data/settings?where={"key":"links_page"}`. Before it leaves the
  server, a `links_page` transform in `stripPrivate` removes hidden sections and
  hidden items, so they never reach a visitor.
- **Admin read and write:** through `/api/manage/settings`. The dashboard reads
  with `manageList`, never the public path, so it sees hidden items.
- **Server check on every write:** in `/api/manage`, when the row's key is
  `links_page`, the value is validated before it's saved. If it fails, the server
  answers 400 with a plain message. It checks:
  - the shape above;
  - each `url` is `https:`, `mailto:` or a site path starting with `/` (never
    `//`); anything else, including `javascript:` and `data:`, is rejected;
  - `imageUrl` and `header.photoUrl` are `https:` or empty;
  - `header.style` is `"round"` or `"hero"` (a missing `header` is saved as
    `{ style: "round", photoUrl: "" }`);
  - lengths are capped (titles 80, subtitles 120, bio 400, 30 sections, 50 items
    a section);
  - `featuredId` names an existing item.
- **No row yet:** the page uses the starting content above, and the Links tab
  offers "Use the starting links" to save it.
- Photos use the existing media upload (Azure Blob) and its type and size
  allow-list.

## Analytics

- Add `/links` to `TRACKED_ROUTES` so page views count.
- New event `link_tap`, whose prop is the item id (validated like a slug). The
  tracker sends it with sendBeacon on click, so navigation isn't held up.
- The dashboard reads the counts the same way the Traffic tab reads events.
- DNT/GPC and the existing caps apply unchanged.

## Where visitors come from

The featured card is the same for every visitor; it doesn't change by platform.
Illona decided this on 2026-12-26 after asking about it. Each platform gets its
own link instead:

- `https://oceaniccoder.dev/links?utm_source=instagram`
- `?utm_source=linkedin`
- `?utm_source=tiktok`
- `?utm_source=youtube`
- `?utm_source=x`
- `?utm_source=github`

The existing tracker already records `utm_source`, so the Traffic tab shows which
platform sends the visits. The Links tab lists these links, each with a Copy
button. The share sheet and the QR code always use the plain `/links` URL.

## SEO and sharing

- Title "Illona Addae · Links", a description built from the bio, and the site's
  share card.
- A canonical URL. The page is indexable.

## Constraints

- React 19, Vite, Tailwind, `src/redesign` design tokens, Azure SWA and Functions,
  and Cosmos.
- WCAG 2.2 AA and mobile first: check it at 390/768/1280/1440 with no sideways
  scroll at 390.
- Reduced motion: no lift or scale animations.
- No new third-party scripts. The QR code is generated in the browser with a small,
  vetted library or a hand-rolled encoder, not an external QR service.
  `api.qrserver.com` was only used in the mockup.
- No AI attribution in commits or the PR. The pre-PR gate runs before the PR.

## Left to the builder

- The component split and file names under `src/redesign/` and the dashboard tab
  folder.
- The exact icon list (Lucide icons for socials, plus a handful of general ones).
- Which QR approach to use, within the constraint above.
- Whether tap counts come from a new endpoint or an extension of the existing
  insights endpoint.

## Calls made after the builder check (mine; Illona can overrule)

1. **Built-in blocks are sections she can show, hide and move, but not edit inside.**
   - Send me a message, Latest on my blog and My website are section documents
     with `kind: "block"` and `block: "message" | "blog" | "website"`. Their
     content comes from code and the site's data.
   - In the Links tab they sit in the same ordered list as her own sections, with a
     visible toggle and up/down buttons, but no item editor.
   - Socials, More and anything she adds (like My tech setup) are ordinary
     `kind: "section"` documents holding items.
   - Subscribe, Share and Save contact belong to the page frame and can't be moved.
2. **The website card shows the first three projects on the site's Projects page**
   (`PROJECTS` in `src/redesign/data.ts`, today West Africa Wander, Craigtec
   Engineering and Witty's Bite), using their desktop shots, with the dark shots
   in dark mode. There's no picker in the first version. If she reorders projects
   on the site, the card follows.
3. **No new container: the page is one `settings` row (`links_page`).** The
   database is at its 25-container limit. No Azure portal change is needed for
   deploy.
