# Design: Living CV

Status: draft, for owner review
Owner: Illona Addae Date: 2026-11-02 Ticket: OC-0 (no Jira for this repo)

## 1. Problem

The CV PDF is edited by hand in a word processor, outside the site, so it drifts from the
portfolio. A lot of what it contains (awards, co-curricular work, GPA, expected graduation,
references, CV-only projects such as OMS) has nowhere to live in the admin today. The owner wants
to keep CV content in the dashboard, have Claude draft project bullets for approval, and press
"Publish CV" to get a server-built PDF that looks like the current one and is what "Download CV"
always serves.

Users: the owner (only admin) edits and publishes. Visitors and recruiters download the PDF,
often through an ATS that reads its text.

## 2. Goals and non-goals

Goals (owner decisions of 2026-10-24, treated as requirements)

1. Claude drafts a project's CV role line and 3 to 5 bullets in the CV's style. The draft is saved
   as a draft, and nothing reaches the CV until the owner approves or edits it.
2. Every project, experience, education and certification item gets a "Show on CV" switch and a CV order.
3. "Publish CV" builds the PDF on the server and stores it on Blob. The public download always
   serves the latest published PDF.
4. The output matches the current CV's layout (section 4.3).
5. CV-only content gets a home in the admin: awards, co-curricular, GPA, expected graduation,
   references, skills lines and CV-only entries.

Non-goals

- Several CV variants (per job, private "full" CV with referee contacts). The model leaves room
  for them, but they are not built.
- A Word or DOCX export.
- Changing how the public site shows projects, experience, education or certifications.
- Publishing automatically after an edit or a draft.

## 3. Constraints and assumptions

- Stack: React 19, TS and Vite in the browser. Azure Functions on Node 22, CommonJS
  (`api/*/index.js`), run as SWA managed functions. Cosmos for data, Blob account
  `oceaniccodermedia` for files. Prefer no new services.
- Cosmos `portfolio` database: 25 containers, the hard cap for shared throughput
  (`api/shared/cosmos.js:41-42`), and cut to 600 RU/s. Database `personal` has 400 RU/s shared
  and exists for owner-only data (`api/shared/finance/repo.js:1-10`).
- The repo is public. No real phone numbers, referee details or font files whose licence
  forbids redistribution may go into the repo or test fixtures.
- SWA proxies managed-function calls with about a 45 s timeout. A 2021 report puts the managed
  API package limit near 30 MB. Both figures are unconfirmed; see the risks table.
- Assumption (unconfirmed): `ANTHROPIC_API_KEY` is set in Azure. No code reads it today; see 4.4.
- Machine: designing only. Nothing was built or run except reading the reference PDF.

## 4. Context: how it works today

### 4.1 Data and reads

- Site content lives one container per kind in `portfolio`: `projects`, `journey` (work
  experience: `role`, `company`, `period`, `location`, `achievements[]`), `education` (`gpa`,
  `classHonours`, `endDate`, `isOngoing`, `location`, `isVisible`, `displayOrder`) and
  `certifications` (`title`, `issuer`, `date`, `platform`, ...). Types are in `src/types/index.ts`.
- Public reads go through `/api/data`. In `api/shared/publicData.js:25-42`, `projects`,
  `journey` and `certifications` have no row or field filter at all. Any field added to those
  rows is public, and so is any row.
- The read-only public `/dashboard` reads through `/api/data` too (`src/services/api/dataApi.ts:4-18`).
  So a CV draft field on a project row would show to every visitor there as well.
- Admin writes go through `/api/manage` (`api/manage/index.js`): generic PATCH/POST, with no
  server-side schema, guarded by `requireAdmin` (`api/shared/adminAuth.js`).
- Finance is the precedent for an owner-private feature. It is one action-dispatch function
  (`api/finance/index.js`), a repo in `personal` with partition `/scope`, and a self-contained
  tab registered in `TabContentExtra.tsx:147` behind `!isReadOnly`.

### 4.2 Files and the CV link

- Media lives in Blob container `media` as `<fileId>/<slug>`, with `Cache-Control: public,
max-age=31536000, immutable` (`api/shared/media.js:30`). The CV today is
  `media/6a5e7d9f002ec987f6e0/illona-addae-resume.pdf` and carries that immutable header (checked
  with curl), so the URL can never be overwritten in place.
- `listFiles` (`api/shared/media.js:248-266`) splits every blob name on `/` and lists it.
  Storage Cleanup (`src/components/AdminDashboard/tabs/StorageCleanupTab.tsx:36-48`) marks any
  file not referenced from Cosmos as an orphan. A CV stored under a new prefix in `media` would
  appear there as junk, and old versions would be offered for deletion.
- The only "Download CV" link on the site is `src/components/About/DownloadCVCard.tsx:13-17`:
  `about.resumeUrl`, with a hardcoded Google Drive URL as fallback. It renders in
  `src/components/About/EducationTab.tsx:55`. The admin sets `resumeUrl` by hand in About ->
  Resume (`tabs/About/ResumeSection.tsx`).

### 4.3 The reference PDF (measured from the file)

- 3 pages, US Letter (612 x 792 pt). It was exported by macOS Quartz from a word processor,
  with Verdana and Verdana-Bold subsets embedded. Bullet glyphs are Arial MT. A few certificate
  issuers are in Calibri 11, which is stray formatting, not design.
- Header: centred. Name in caps, Verdana regular 13.9 pt. Title in Verdana Bold 10.1 pt. Then
  three contact lines at 8.4 pt (location; phone / nationality; email). Then a link line,
  "LinkedIn Profile | GitHub Profile | Portfolio Website", underlined, with URI annotations to
  linkedin.com/in/illonaaddae, github.com/illonaaddae and oceaniccoder.dev.
- Body: Verdana 8.4 pt, line pitch about 11.3 pt. Left text edge 53 to 54 pt. Right-aligned
  dates end near 558 pt. Bottom margin about 72 pt.
- Section heading: Verdana Bold, caps, 8.4 pt (EDUCATION is 7.9 pt). A black horizontal rule
  runs from x 51.84 to 559.44, about 3 pt below the heading baseline. Rule weight is not
  measured yet; the spike in section 10 covers it.
- Entry pattern: a bold left line ("Org, – Location", location in regular weight) with a bold
  right-aligned date. Then a bold sub-line (role, or "Org | Type | Role") with an optional
  right-aligned date. Then bullets with a hanging indent of 18 pt. The bullet indent is
  inconsistent today (x 54 or 72).
- Sections in order: EDUCATION, ACHIEVEMENTS/AWARDS, WORK EXPERIENCE, PROJECTS AND RESEARCH,
  CERTIFICATIONS (bullet list, right date), CO-CURRICULAR ACTIVITIES, SKILLS ("Label: items"
  bullets), REFERENCES, then the footnote "\*WASSCE – West African Senior School Certificate
  Examination".
- References currently read "Available upon request". No referee details are published today.
- Quirks a faithful rebuild would either copy or clean (owner decision D3): ", –" between
  organisation and location; "Germany(Online)"; a stray "-en" after "180 ECTS"; "Cumulative GPA:
  N/A/5.00"; mixed date forms (Sept, Sep., full months); mixed bullet indents; Calibri runs.

### 4.4 AI today

- No code calls Anthropic. `grep -ri anthropic api src` finds nothing. The "AI quote drafter" is
  only a proposal (`docs/superpowers/specs/2026-10-10-client-quotes-design.md` section 15, never
  built), even though CLAUDE.md lists `ANTHROPIC_API_KEY` for it.
- The chatbot calls OpenAI with Node's `https` and no SDK (`api/chat/index.js:75-143`), with an
  in-memory per-IP limit. `api/shared/rateLimit.js:13` has a reusable fixed-window limiter.

```mermaid
flowchart LR
  V[Visitor] -->|About page| SPA[React SPA on SWA]
  SPA -->|GET /api/data/*| DATA[/api/data/]
  SPA -->|Download Full CV: about.resumeUrl| BLOB[(Blob media/&lt;id&gt;/illona-addae-resume.pdf)]
  ADM[Owner in /admin] -->|/api/manage/*| MANAGE[/api/manage/]
  ADM -->|About -> Resume upload| MEDIA[/api/media/] --> BLOB
  DATA --> COS[(Cosmos portfolio: 25 containers)]
  MANAGE --> COS
  WORD[Word processor on Mac] -.->|export PDF, upload by hand| ADM
```

## 5. Options and trade-offs

### Q1. Where CV data lives

The data has two kinds:

- Per-item CV state on site records: show, order, approved role line and bullets, a draft, and
  overrides such as a GPA line.
- CV-only content: profile header, awards, co-curricular, skills lines, references, footnotes,
  CV-only entries, and the publish history.

**A. Fields on existing records plus a private profile row.** Add a `cv` object to
`projects`, `journey`, `education` and `certifications` rows. Put CV-only projects in `projects`
with `showOnSite: false`. Put the profile JSON in a private `settings` row.

- Cost: every public collection needs `omit: ["cv"]`. `projects` needs a new row filter
  (`showOnSite`), and every place that lists projects needs checking: project pages, slugs,
  case studies, overview counts and the chat context.
- Risk: one missed `omit` or filter puts drafts, or a CV-only employer project, into public
  JSON and the public `/dashboard`.
- Generic `/api/manage` writes have no validation.

**B. A CV overlay store in `personal` (no new container in `portfolio`).** Add one container `cv`
in the existing `personal` database, partition `/scope` = `"cv"`, created on first use like
`finance`. It holds the profile doc, one overlay doc per CV entry (a link `{collection, id}` to
a site record, or none for CV-only entries), the drafts, the publish pointer, version records
and AI usage counters.

- Site records are untouched. `/api/data` and the public site do not change.
- Cost: a join at render and load time (about 4 small reads from `portfolio` plus 1 query on
  `cv`). Overlays can be orphaned when a site item is deleted.
- RU: shares the 400 RU/s with finance at no extra charge. CV traffic is a few requests a day.

**C. Smallest change: a single CV JSON document.** Keep one document with the whole CV, all
text copied in, edited as a form, with no links to site records.

- Cheapest to build.
- But it fails requirement 2 in spirit: there is no per-item switch on site items, and every
  edit to a project must be made twice. It also cannot ground the AI draft in the live project
  record.

| Criterion                 | A: fields on records                         | B: overlay in `personal`                      | C: one JSON doc  |
| ------------------------- | -------------------------------------------- | --------------------------------------------- | ---------------- |
| Meets reqs 1, 2, 5        | Yes                                          | Yes                                           | Partly (2 weak)  |
| Public exposure risk      | High (needs filters on 3 public collections) | None (no public reader of `personal`)         | None             |
| Change to live site paths | publicData, project lists, dashboard         | None                                          | None             |
| Container cap / RU        | No new container                             | No new `portfolio` container; shares 400 RU/s | No new container |
| Validation                | Generic manage, none                         | Own function with model checks                | Own function     |
| Orphans                   | None                                         | Possible, handled at load                     | n/a              |
| Reversibility             | Fields linger on public rows                 | Drop one container                            | Drop one doc     |

**Deciding factor:** exposure. `projects`, `journey` and `certifications` are fully public, and
so is the read-only dashboard. B keeps drafts and CV-only items off every public path by
construction, not by remembering a filter.

**Recommendation: B.**

- I would switch to A if the owner wants CV-only projects to appear on the site later, because
  they would then belong in `projects` anyway.
- I would also switch to A if `personal` must stay finance-only. In that case B's fallback is
  one private row in `portfolio.settings`, accepting generic-manage writes.

### Q2. PDF engine (Node 22, consumption, SWA managed)

| Criterion                                    | pdfkit 0.17                                                                                         | pdf-lib 1.17 + fontkit                                            | @react-pdf/renderer                                                                        | Headless Chromium (puppeteer-core + chromium pkg)                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Layout fidelity to a fixed 1-column template | High. Absolute positions, `widthOfString` for right-aligned dates, `heightOfString` for page breaks | High but manual: no line wrapping, which we would write ourselves | Good. Flexbox, but less control over exact baselines; hyphenates by default (must disable) | Highest for HTML/CSS, but print CSS needs tuning                                |
| Fonts                                        | Embeds and subsets TTF/OTF/WOFF                                                                     | Embeds via @pdf-lib/fontkit; subsetting has known glyph bugs      | Font.register, subsets                                                                     | System or bundled fonts                                                         |
| Text selectable, ATS                         | Yes, real text, link annots                                                                         | Yes                                                               | Yes                                                                                        | Yes                                                                             |
| Module format                                | CommonJS, fits `api/`                                                                               | CommonJS                                                          | ESM-first, needs `import()` from CJS, React on the server                                  | CJS, but a ~60 MB+ browser binary                                               |
| Bundle and cold start                        | One pure-JS library, no native code                                                                 | Small                                                             | Larger (React, yoga layout)                                                                | Very large; likely over the managed-API size cap; slow cold start; memory heavy |
| Maintenance                                  | Active (0.17.2, Aug 2025)                                                                           | Last release 2021                                                 | Active                                                                                     | Active                                                                          |
| Team fit                                     | Plain JS like the rest of `api/`                                                                    | Plain JS                                                          | React skills reused                                                                        | New ops surface                                                                 |

**Deciding factor:** exact control of positions in a tiny CommonJS package with no native or
browser binary. **Recommendation: pdfkit.**

- Split the code into two parts:
  - a pure `layout()` that turns the CV model into draw operations (testable, and tolerance-checked
    against the measured template);
  - a thin painter that feeds those operations to pdfkit.
- I would change my mind if the owner wants web-style theming of the CV (then react-pdf), or if
  SWA moves to a bring-your-own Functions app with room for Chromium.

**Fonts** (owner decision D2). Verdana is Microsoft's. The Mac's copy may not be redistributed,
and the repo is public, so it can never be committed. Options:

- (a) DejaVu Sans (Bitstream Vera licence, free to redistribute and embed). It is visually close
  to Verdana but I could not confirm it is metric-compatible, so line breaks will differ
  slightly. It goes in `api/shared/cv/fonts/` with its licence file.
- (b) A licensed Verdana (or Verdana Pro), bought from Monotype for server or app use, stored in
  a private Blob container and read once at cold start. It is never in the repo.
- Recommendation: build on (a) behind a font loader that reads (b) when `CV_FONT_BLOB_PREFIX` is
  set, so the font can switch with no code change.
- The bullet glyph comes from the same font (DejaVu has U+2022), so Arial is not needed.
- Text stays real text, so ATS parsing works. Set the title, author and subject metadata.

### Q3. AI draft flow

**A. One admin action on a new `/api/cv` function (recommended).**

1. The browser sends only `{action:"draft", entryId}`.
2. The server loads the linked project (and its `project_case_studies` row) from Cosmos itself,
   or the CV-only entry's `sourceNotes`.
3. It calls the Messages API with structured JSON output and validates the result.
4. It stores the result as `entry.draft`.

- Grounded in the server's copy of the data, so the client cannot steer the prompt beyond what
  the owner already saved.

**B. The browser sends free text to a generic "complete" endpoint.**

- Simpler, but the endpoint becomes an open, owner-authenticated LLM proxy, and the result is not
  tied to a record. Rejected.

**C. Smallest change: no AI.** The owner writes the bullets by hand in the entry editor.

- This is what the system falls back to when the key or cap is missing, so it ships first anyway.

Details of A in section 7.4.

### Q4. Publish, versions and the stable URL

**A. Pointer function.** `/api/cv-download` 302-redirects to the current immutable version blob.

- One function call per download, so a cold start for recruiters.
- Downloads fail when Functions are down.

**B. Fixed "latest" blob plus a private archive (recommended).**

- Every publish writes:
  - `cv-archive/v0007-20261102.pdf`, private, immutable;
  - the public `cv/illona-addae-cv.pdf`, overwritten, short cache.
- Downloads are served by Blob directly, with no function in the path.
- Rollback writes an archived version back over the public blob and moves the pointer.

**C. Smallest change.** Publish only overwrites one blob, with no history and no rollback.
Rollback is a stated requirement area, so no.

Why two containers rather than a prefix in `media`:

- `media` blobs carry a 1-year immutable cache and appear in Storage Cleanup (section 4.2).
- Old CV versions should not be public. If the owner drops the phone number later, archived
  versions stay private.
- Creating two containers is a shared-infrastructure change for the owner to approve (D9).

**Recommendation: B.**

- Stable public URL: `https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf` (the container was `cv` in this plan; Azure needs 3+ characters, see PR 6).
- Optional vanity route `https://oceaniccoder.dev/cv` as an SWA `routes` redirect
  (`staticwebapp.config.json`), with no function.
- Headers on the latest blob: `Cache-Control: public, max-age=300`,
  `Content-Type: application/pdf`, `Content-Disposition: inline; filename="Illona-Addae-CV.pdf"`,
  and metadata `cvversion=7`.
- The old media URL stays as it is. It may be linked from past applications, and its immutable
  header means it cannot be refreshed reliably anyway.

### Q5. References on a public PDF (owner decision D1)

| Option                                                        | Privacy                                                                                                                                     | Effort |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Keep "Available upon request" (today's text)                  | No third-party data published or stored                                                                                                     | None   |
| List referee name, role and org only, with contact on request | Low; needs each referee's agreement to be named                                                                                             | Small  |
| List full contacts (email, phone)                             | Referees' personal data on a public, indexable, scrapeable file; needs explicit consent from each, and their spam risk is the owner's doing | Small  |

Recommendation: keep "Available upon request".

- The model still stores `references.mode`. If the owner chooses "listed", referee rows are
  stored only in the private `cv` container and rendered only in that mode.
- Never put referee data in the repo or fixtures.

### Q6. Admin UI

**A. One new "CV" tab, owner-only like Finance (recommended).** Four sub-views:

- Sections. One ordered list per CV section, mixing linked site items (badge "Site") and CV-only
  ones (badge "CV only"). Each row has the Show switch, up and down order buttons, Edit, and,
  for projects, "Draft with AI". A row with a pending draft shows "Draft waiting".
- Profile. Header and contact, awards, co-curricular, skills lines, references mode, footnotes.
- Preview. "Build preview" renders the PDF server-side without storing it, shows it in an
  `<iframe>` from a blob URL, and lists warnings (shown entries with no approved text, orphaned
  links, overflowing lines, page count changed from the last publish).
- Publish. A "Publish CV" button with an optional note. A confirm dialog shows the warnings and
  the page count. Below it, the version history with "Make current" (rollback) and "Download".

**B. A switch inside each of the 4 existing forms, plus a CV tab for the rest.**

- Closer to the literal wording of requirement 2, but it touches 4 form folders and their
  submit handlers, and it spreads CV state across two places.
- It can be added later as a read-only badge ("On CV") in each list.

Recommendation: A. Whether the switch must also appear in each form is D4.

- Hidden when `isReadOnly`.
- Register in both `TabType` unions (`src/components/AdminDashboard/types.ts` and
  `SidebarParts/types.ts`), `SidebarParts/tabs.ts` and `TabContentExtra.tsx`.

## 6. Recommendation summary

- Data: a CV overlay in `personal.cv`.
- Rendering: pdfkit with a pure layout module and a swappable font.
- AI: `/api/cv` action `draft` grounded in server data, saved as a draft, approve as a separate action.
- Publishing: a public "latest" blob plus a private archive, with rollback by copy.
- UI: one owner-only CV tab with a server-rendered preview.
- References: default to "Available upon request".

What would change it:

- The owner wants CV-only items on the site (data option A).
- A CV theme engine is wanted (react-pdf).
- Verdana cannot be licensed and DejaVu's line breaks are unacceptable. The fallback is to
  re-tune sizes to fit, not to change engine.

## 7. Design

### 7.1 Components

```mermaid
flowchart LR
  subgraph Browser
    TAB[CV tab: Sections / Profile / Preview / Publish]
    DL[DownloadCVCard]
  end
  subgraph SWA managed Functions
    CV[/api/cv  POST action/]
    subgraph shared/cv
      MODEL[model.js validate]
      REPO[repo.js personal.cv]
      RESOLVE[resolve.js overlay + site rows -> CvDocument]
      LAYOUT[layout.js CvDocument -> draw ops]
      PAINT[paint.js ops -> pdfkit bytes]
      DRAFT[draft.js prompt + Messages API + validate]
      STORE[store.js Blob cv / cv-archive]
    end
  end
  TAB --> CV
  CV --> MODEL & REPO & RESOLVE & DRAFT & STORE
  RESOLVE --> LAYOUT --> PAINT
  REPO --> PCOS[(Cosmos personal.cv)]
  RESOLVE --> COS[(Cosmos portfolio: projects, journey, education, certifications, project_case_studies)]
  DRAFT --> ANT[Anthropic Messages API]
  STORE --> PUB[(Blob cv/ public read)]
  STORE --> ARC[(Blob cv-archive/ private)]
  DL -->|stable URL| PUB
```

Responsibilities

- `api/cv/index.js`: `requireAdmin`, then `readJson`, dispatch on `action`, and `handleError`
  (the same shape as `api/finance/index.js`).
- `shared/cv/model.js`: validates profile and entry input (lengths, counts, URL schemes `https:`
  and `mailto:` only, no control characters). Pure.
- `shared/cv/repo.js`: the `personal.cv` container, created on first use. Single-partition reads.
  Writes use `IfMatch` etags. Reorders use a transactional batch.
- `shared/cv/resolve.js`: joins the overlays with the site rows into a `CvDocument`, fills
  defaults (e.g. experience bullets fall back to `journey.achievements`), skips hidden, orphaned
  and unapproved entries, and returns `warnings[]`. Pure, given its inputs.
- `shared/cv/layout.js`: turns a `CvDocument` plus font metrics into
  `{ pages: DrawOp[][], warnings }`. Pure. All template constants (section 4.3) live here.
- `shared/cv/paint.js`: draws `DrawOp`s with pdfkit and returns a Buffer. Sets the metadata.
- `shared/cv/draft.js`: builds the prompt, calls the Messages API with `fetch` and an
  `AbortController`, validates the result, and returns a draft. No SDK: the chatbot already calls
  an LLM over plain HTTPS, and one POST does not justify a dependency.
- `shared/cv/store.js`: writes and reads the two Blob containers through `getContainer`-style
  helpers from `shared/media.js`, extended to take a container name. It does not use `listFiles`.

### 7.2 Data model (`personal` db, container `cv`, partition `/scope` = "cv")

```ts
// id "profile"
interface CvProfile {
  id: "profile";
  scope: "cv";
  type: "profile";
  header: {
    name: string;
    title: string;
    lines: string[]; // location; phone / nationality; email
    links: { label: string; url: string }[];
  }; // LinkedIn / GitHub / Portfolio
  awards: { id: string; title: string; issuer?: string; year: string; order: number }[];
  coCurricular: {
    id: string;
    org: string;
    role: string;
    period: string;
    bullets: string[];
    order: number;
  }[];
  skills: { id: string; label: string; items: string; order: number }[]; // "Languages: ..."
  references: {
    mode: "on-request" | "listed";
    text: string; // default "Available upon request"
    referees: {
      id: string;
      name: string;
      role: string;
      org: string;
      email?: string;
      phone?: string;
    }[];
  };
  footnotes: string[]; // "*WASSCE – ..."
  createdAt: string;
  updatedAt: string;
}

// id "entry.<section>.<sourceId>" for a linked item, "entry.<section>.cv-<newId>" for CV-only
interface CvEntry {
  id: string;
  scope: "cv";
  type: "entry";
  section: "education" | "experience" | "projects" | "certifications";
  source: {
    collection: "education" | "journey" | "projects" | "certifications";
    id: string;
  } | null;
  show: boolean;
  order: number; // ascending within the section, gaps allowed (10, 20, ...)
  fields: {
    // CV-only content, or overrides of the linked record
    title?: string;
    org?: string;
    location?: string;
    period?: string;
    periodRight?: string;
    subtitle?: string; // e.g. degree line, or "Team Member (Final Year Project)"
    gpa?: string;
    gpaScale?: string; // renders "Cumulative GPA: 4.30/5.00"
    expectedGraduation?: string; // renders "Expected Date of Graduation: September 2027"
    label?: string; // certifications: "(In-progress)"
  };
  sourceNotes?: string; // CV-only projects: what the AI drafts from (max 8,000 chars)
  approved?: { roleLine: string; bullets: string[]; approvedAt: string };
  draft?: {
    roleLine: string;
    bullets: string[];
    warnings: string[];
    model: string;
    promptVersion: number;
    sourceHash: string;
    createdAt: string;
    usage: { inputTokens: number; outputTokens: number };
  };
  createdAt: string;
  updatedAt: string;
}

// id "publish": the pointer, the one document every publish and rollback swaps with IfMatch
interface CvPublishState {
  id: "publish";
  scope: "cv";
  type: "publish";
  current: number | null;
  next: number;
  latestSyncedVersion: number | null;
}

// id "version.0007"
interface CvVersion {
  id: string;
  scope: "cv";
  type: "version";
  version: number;
  archiveBlob: string;
  sha256: string;
  bytes: number;
  pages: number;
  publishedAt: string;
  publishedBy: string;
  note?: string;
  snapshot: CvDocument; // the resolved content, for audit and diff (< 100 KB)
}

// id "ai-usage.2026-11-02"
interface CvAiUsage {
  id: string;
  scope: "cv";
  type: "ai-usage";
  day: string;
  drafts: number;
  inputTokens: number;
  outputTokens: number;
}
```

Rules

- Bullets: 1 to 6 per entry, each up to 300 chars. The role line is up to 160 chars. AI drafts
  must have 3 to 5 bullets.
- A linked entry's text resolves in this order: approved, then overrides, then the site record.
  For projects, `approved` is required; otherwise the entry is skipped with a warning. For
  experience, the bullets fall back to `journey.achievements`.
- A linked item with no overlay is not shown on the CV (default off), so a new site project
  never appears on the CV unannounced. A migration (section 8) creates overlays for today's items.
- Orphans (overlay links an id that no longer exists): reported in `load` and in preview
  warnings, skipped at render, and deletable from the UI.

### 7.3 Contract: `POST /api/cv` (admin only, JSON, `Cache-Control: no-store`)

| action          | input                                        | output                                                                                                                                                                      | errors                                                                                                                                                                                        |
| --------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load`          | none                                         | `{ profile, entries, sources: { projects, journey, education, certifications }, publish: { current, versions: CvVersionSummary[] }, ai: { enabled, usedToday, dailyCap } }` | 503 store unavailable                                                                                                                                                                         |
| `saveProfile`   | `{ profile, etag }`                          | `{ profile, etag }`                                                                                                                                                         | 400 invalid, 409 stale                                                                                                                                                                        |
| `saveEntry`     | `{ entry, etag? }` (create when no etag)     | `{ entry, etag }`                                                                                                                                                           | 400, 409                                                                                                                                                                                      |
| `deleteEntry`   | `{ id, etag }`                               | `{ deleted: true }`                                                                                                                                                         | 404, 409                                                                                                                                                                                      |
| `reorder`       | `{ section, ids: string[] }`                 | `{ entries }`                                                                                                                                                               | 400 (ids not exactly the section's entries)                                                                                                                                                   |
| `draft`         | `{ entryId }`                                | `{ entry }` with `draft` set                                                                                                                                                | 400 not a project, or no source text; 404; 429 daily cap or per-minute limit; 503 AI not configured or upstream down; 502 model output failed validation twice                                |
| `approve`       | `{ entryId, roleLine, bullets, etag }`       | `{ entry }` (`approved` set, `draft` cleared)                                                                                                                               | 400, 409                                                                                                                                                                                      |
| `discardDraft`  | `{ entryId, etag }`                          | `{ entry }`                                                                                                                                                                 | 409                                                                                                                                                                                           |
| `preview`       | none                                         | `{ pdfBase64, pages, warnings }`                                                                                                                                            | 422 nothing to render; 500 render failed                                                                                                                                                      |
| `publish`       | `{ expectedCurrent: number \| null, note? }` | `{ version, latestUrl, pages, warnings }`                                                                                                                                   | 409 someone published meanwhile; 422 blocking warnings; 502 Blob write failed; 207-style `{ version, latestSynced: false }` when the archive and pointer succeeded but the latest copy failed |
| `rollback`      | `{ version, expectedCurrent }`               | `{ current }`                                                                                                                                                               | 404, 409                                                                                                                                                                                      |
| `syncLatest`    | none                                         | `{ latestSyncedVersion }`                                                                                                                                                   | 502                                                                                                                                                                                           |
| `deleteVersion` | `{ version }`                                | `{ deleted }`                                                                                                                                                               | 409 if current                                                                                                                                                                                |

- The preview returns base64 JSON, so it reuses `send()` from `api/shared/http.js`.
- `readJson`'s 64 KB body cap is fine for every input. Profile and entries are small.

### 7.4 AI draft

```mermaid
sequenceDiagram
  participant A as Owner (CV tab)
  participant F as /api/cv
  participant P as personal.cv
  participant C as portfolio (projects, case studies)
  participant M as Messages API
  A->>F: {action:"draft", entryId}
  F->>F: requireAdmin, per-instance limit (3/min)
  F->>P: read entry + ai-usage.today
  alt AI disabled, or drafts today >= cap
    F-->>A: 503 or 429 with reason (owner writes by hand)
  end
  F->>C: read project + case study by source.id (or use entry.sourceNotes)
  F->>F: build prompt: style rules + 2 approved bullets sets as examples + record fields
  F->>M: POST /v1/messages (structured JSON output, max_tokens 800, 25 s abort)
  alt timeout / 429 / 5xx
    F-->>A: 503 "Claude did not answer, try again" (no retry inside the request)
  end
  F->>F: validate schema, 3-5 bullets, lengths, strip em dashes; on fail retry once
  F->>P: patch entry.draft (IfMatch) + increment ai-usage (same partition batch)
  F-->>A: entry with draft
  A->>A: edit in place
  A->>F: {action:"approve", roleLine, bullets, etag}
  F->>P: entry.approved = edited text, draft removed
```

Prompt grounding

- System prompt with the CV style rules:
  - past-tense action verbs (present tense for a current role), one claim per bullet;
  - no invented numbers, metrics, team sizes or clients, so only facts in the record;
  - at most 2 printed lines (about 190 chars) per bullet;
  - no em or en dashes (house style, `api/chat/index.js` prompt);
  - role line pattern "Context | Type | Role" as in the reference;
  - an optional last bullet "Tech stack: ..." when technologies are known.
- Two approved entries from the same CV as style examples.
- The record: title, description, longDescription, role, teamSize, timeline, technologies,
  keyFeatures, challenge, solution, results, the case-study text, or `sourceNotes`.

Output schema

- `{ roleLine: string, bullets: string[3..5], warnings: string[] }`.
- `warnings` is the model's list of claims it could not ground and fields it found missing. It
  is shown only in the admin.

Cost and safety

- Admin only (`requireAdmin`).
- Per-instance limiter (`createRateLimiter({limit: 3})`) to stop double-clicks.
- A durable daily cap in `ai-usage.<day>` (default 30 drafts/day, env `CV_DRAFT_DAILY_CAP`,
  owner decision D6). Inputs are truncated to 12,000 chars and `max_tokens` is 800, so one
  draft's cost is bounded.
- The model comes from env `CV_DRAFT_MODEL`, with a default picked at build time from the
  current models page.
- Structured output uses the current request shape (`output_config.format` with a JSON schema,
  or a forced tool call). Check it against the live docs when PR 4 is built, and validate on the
  server regardless.

Never auto-publish

- `draft` writes only `entry.draft`. The resolver reads only `approved`.
- `publish` is a separate, confirmed action.

Failure handling

- If `ANTHROPIC_API_KEY` is missing, the AI is "not configured": a 503 with a clear message,
  logged once per instance. The UI hides the AI button when `load` says `ai.enabled=false`.

### 7.5 Publish and rollback

```mermaid
sequenceDiagram
  participant A as Owner
  participant F as /api/cv
  participant P as personal.cv
  participant B as Blob (cv-archive, cv)
  A->>F: {action:"publish", expectedCurrent: 6}
  F->>P: read publish state, profile, entries; read site rows
  F->>F: resolve -> layout -> paint (in memory)
  alt blocking warnings (no entries, overflow off page)
    F-->>A: 422 with warnings
  end
  F->>B: put cv-archive/v0007-20261102.pdf (If-None-Match *)
  F->>P: batch: create version.0007 + replace publish {current:7,next:8} IfMatch
  alt 412 (another publish won)
    F-->>A: 409; archive blob v0007 left as an unreferenced orphan, listed for cleanup
  end
  F->>B: put cv/illona-addae-cv.pdf (cache 300 s, metadata cvversion=7)
  alt Blob write fails
    F-->>A: {version:7, latestSynced:false} -> UI shows "Retry sync"
  end
  F->>P: publish.latestSyncedVersion = 7
  F-->>A: {version:7, latestUrl}
```

- Ordering: archive, then pointer, then latest. A failure at any step leaves a state that `load`
  can detect (`current != latestSyncedVersion`) and `syncLatest` can repair idempotently. The
  public file is never newer than the pointer.
- Rollback: read `cv-archive/vNNNN`, write it over `cv/illona-addae-cv.pdf`, and set
  `current = NNNN` with IfMatch. History is never rewritten.
- Time budget: render plus two small uploads is well under the 45 s proxy limit. Rendering is
  synchronous CPU for a 3-page document. Measure it in the spike.
- Caching: the public blob has `max-age=300`, so a publish shows within 5 minutes. The admin
  "Open" link adds `?v=7` to bypass caches.

### 7.6 Site link

- `DownloadCVCard.tsx` replaces the Google Drive fallback with the stable URL from a constant in
  `src/utils/imageUrls.ts`, beside the existing media base.
- A one-time data step sets `about.resumeUrl` to the stable URL.
- About -> Resume shows "Managed by the CV tab", with the URL and a link there, and keeps the
  manual upload as an override. Whether to remove the override is the owner's call (D10).

### 7.7 Auth, security, privacy

- Every action goes through `requireAdmin`, which also enforces same-origin and JSON. Nothing in
  `personal` is reachable from `/api/data`.
- URLs in header links are limited to `https:` and `mailto:`, so a pasted `javascript:` link
  cannot end up in a PDF annotation.
- The public PDF is public and indexable. It contains the phone number and email today (D8).
- Referee rows are stored only if the owner picks "listed" (D1).
- Fixtures and tests use made-up data. The real profile is entered through the UI, never seeded
  from the repo.

### 7.8 Observability

- `context.log` lines at each step:
  - `cv.publish` with version, bytes, pages and ms;
  - `cv.draft` with model, tokens, ms and outcome;
  - `cv.sync` failures.
- No PDF text and no prompt text in the logs.
- The CV tab shows the current version, the latest-synced status, today's AI usage against the
  cap, and the last publish time.

### 7.9 Test strategy

- Unit tests (Vitest, the existing pattern in `api/**/*.test.js` with `fakeCosmos.js`):
  - `model.js` validation;
  - `resolve.js` defaults, orphans and hidden or unapproved skips;
  - `draft.js` validation of good, short, long and dashed output, with the fetch stubbed;
  - the `api/cv` action dispatch with fake repo and store, covering 401/403, 409 stale, the cap
    and publish ordering failures.
- Layout golden test: a fixture `CvDocument` built like the reference, with fake contact data.
  `layout()` must place the name, headings, rules, right-aligned dates and bullet indents within
  1 pt of the measured template constants, and must not leave a heading or entry header alone at
  the bottom of a page.
- Paint smoke test: pdfkit produces a Buffer that starts with `%PDF-`, has the expected page
  count, and contains the link annotations.
- Manual acceptance (owner): put the published PDF next to the reference PDF, and check that
  text can be selected and copied in Preview and Acrobat. Run one free ATS parser check.
- UI: Testing Library tests for the CV tab (switch, reorder, draft badge, approve, publish
  confirm), plus a browser check per CLAUDE.md.

## 8. Rollout (PRs in build order, each well under 24 files)

| PR                             | Scope                                                                                                                                                                                                                                                                                                                                                                 | Files (approx.) |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 0 Spike (no merge)             | Measure the rule weight and spacing exactly. Render a fixture with pdfkit and DejaVu Sans, compare line breaks against Verdana (local Mac copy, not committed), time cold render, check the `api/` package size with pdfkit added. Writes the numbers into this doc.                                                                                                  | n/a             |
| 1 CV store and API skeleton    | `api/cv/{index.js,function.json,actions.js,cv.test.js}`, `api/shared/cv/{model.js,model.test.js,repo.js,repo.test.js}`. Actions: load, saveProfile, saveEntry, deleteEntry, reorder. No rendering, no AI.                                                                                                                                                             | 8               |
| 2 CV tab: Sections and Profile | `src/services/api/cv.ts` (+test), `tabs/Cv/{CvTab,SectionsView,EntryEditor,ProfileView,ui}.tsx` (+tests), both `TabType` files, `SidebarParts/tabs.ts`, `TabContentExtra.tsx`. Ends with the owner able to enter all CV content.                                                                                                                                      | about 14        |
| 3 Renderer and preview         | add `pdfkit` (pinned) to `api/package.json` + lock, `api/shared/cv/{resolve,layout,paint}.js` + tests, `fonts/` (DejaVu Sans regular/bold + LICENSE), `preview` action, `tabs/Cv/PreviewView.tsx`.                                                                                                                                                                    | about 14        |
| 4 AI drafts                    | `api/shared/cv/draft.js` + test, `draft`/`approve`/`discardDraft` actions, usage counter, `tabs/Cv/DraftPanel.tsx` + test, CLAUDE.md env rows (`ANTHROPIC_API_KEY` now real, `CV_DRAFT_MODEL`, `CV_DRAFT_DAILY_CAP`).                                                                                                                                                 | about 8         |
| 5 Publish, history, rollback   | `api/shared/cv/store.js` + test, small change in `shared/media.js` to take a container name, publish/rollback/syncLatest/deleteVersion actions, `tabs/Cv/PublishView.tsx` + test, CLAUDE.md (`CV_BLOB_CONTAINER`, `CV_ARCHIVE_CONTAINER`, `CV_FONT_BLOB_PREFIX`). Infra (owner approves): create Blob containers `cv` (public read: blob) and `cv-archive` (private). | about 9         |
| 6 Switch the site link         | `DownloadCVCard.tsx`, `utils/imageUrls.ts`, `ResumeSection.tsx`, optional `staticwebapp.config.json` `/cv` redirect, test. Data step: set `about.resumeUrl`, first publish.                                                                                                                                                                                           | about 5         |

Migration of content

- After PR 2 the owner enters today's CV in the tab: create overlays for the existing site items
  and CV-only entries for OMS, WasteFlow and others, then fill awards, co-curricular and skills.
- A local, untracked import script is possible, but it would put the phone number in a file;
  manual entry takes roughly 30 to 60 minutes and avoids that.
- The first publish happens only after a side-by-side check with the reference.

Rollback of the feature

- PR 6 is the only visitor-facing change. Reverting it, or setting `about.resumeUrl` back to the
  old media URL, restores today's behaviour instantly.
- The `cv` container and blobs are additive.

## 9. Risks and open questions

| Risk or unknown                                                         | Owner                 | How to retire                                                                                         | Blocks |
| ----------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- | ------ |
| DejaVu Sans line breaks differ from Verdana, so "matches exactly" fails | Architect, then owner | Spike PR 0: render the reference content in both, diff the line breaks; owner decides D2              | PR 3   |
| Managed API package size or proxy timeout (unconfirmed 30 MB / 45 s)    | Engineer              | Spike: measure `api/` zipped size with pdfkit and fonts; time a cold publish in a preview environment | PR 3   |
| `ANTHROPIC_API_KEY` not actually set (no code has used it)              | Owner                 | Confirm in Azure, Configuration; `load` reports `ai.enabled`                                          | PR 4   |
| AI invents claims                                                       | Engineer              | Grounding plus rules, a `warnings` list, approval gate, and the resolver reads only approved text     | none   |
| Publish partially fails (pointer moves, latest not written)             | Engineer              | Ordered writes, `latestSyncedVersion`, idempotent `syncLatest`; tests for each failure step           | none   |
| Two tabs publish at once                                                | Engineer              | IfMatch on the `publish` doc; the loser gets 409                                                      | none   |
| `personal` 400 RU/s shared with finance                                 | Engineer              | CV is a few requests a day; single-partition reads; check RU charge in the spike                      | none   |
| Orphaned overlays after a site item is deleted                          | Engineer              | Shown in `load` and preview warnings, skipped at render                                               | none   |
| Old media CV URL keeps circulating                                      | Owner                 | Decide whether to leave it (default) or replace its content (cache-immutable, unreliable)             | none   |
| Two `TabType` unions drift                                              | Engineer              | Update both in PR 2; test that the sidebar renders the CV tab                                         | PR 2   |

## 10. Owner decisions still open

1. **D1 References.** Keep "Available upon request" (recommended), list names only, or list full
   contacts with each referee's consent.
2. **D2 Font.** Free DejaVu Sans (close, not identical), or buy a server licence for Verdana and
   keep the file in a private Blob (exact look, ongoing licence).
3. **D3 Quirks.** Reproduce the reference's punctuation and indent inconsistencies exactly, or
   normalise them: one bullet indent, one date format, "Org – Location", no "-en" or "N/A/5.00".
   The recommendation is to normalise and keep the layout.
4. **D4 Switch placement.** CV tab only (recommended), or also a "Show on CV" switch inside each
   of the 4 existing forms.
5. **D5 Default for new items.** Off until added (recommended), or on.
6. **D6 AI limits.** Daily draft cap (default 30) and model tier (cost versus quality).
7. **D7 Stable URL.** File name (`illona-addae-cv.pdf`?), and whether to add `oceaniccoder.dev/cv`.
8. **D8 Personal data on the public PDF.** Keep the phone number and nationality line?
9. **D9 Infrastructure.** Approve creating the Cosmos container `personal.cv` and the Blob
   containers `cv` (public) and `cv-archive` (private).
10. **D10 Manual upload.** Keep the About -> Resume manual upload as an override, or remove it
    once the CV tab is live.
11. **D11 Blocking rules.** Should publish refuse when the PDF grows past 3 pages, or only warn?

## 11. ADR

# ADR-001: Living CV built from an overlay store and rendered with pdfkit

- Status: proposed
- Date: 2026-11-02
- Deciders: Illona Addae
- Ticket: OC-0

### Context

The CV is maintained by hand in a word processor and drifts from the site. CV-only content has no
home in the admin. `portfolio` is at the 25-container cap and 600 RU/s. `projects`, `journey` and
`certifications` are served with no field filter to the public site and the read-only dashboard.
Functions are CommonJS on SWA managed Functions, with a 45 s proxy timeout (unconfirmed) and a
package size limit. The repo is public. Verdana cannot be redistributed.

### Decision

We will keep all CV state in a new container `cv` in the existing private `personal` database:
overlays linked to site records, CV-only entries, the profile, drafts, publish history and AI
usage. It will be edited through one admin-only `/api/cv` action function. The PDF will be
rendered server-side with pdfkit from a pure layout module that encodes the measured template,
using DejaVu Sans unless a licensed Verdana is provided from a private Blob. Claude drafts go only
to `entry.draft`. Rendering reads only approved text. Publishing writes an immutable private
archive copy, moves a pointer with an etag check, and then overwrites one public, short-cache blob
that the site links to.

### Options considered

1. CV fields on site records. Simple joins, but drafts and CV-only items end up on public read
   paths unless several filters are added and kept correct.
2. Overlay store in `personal` (chosen). No public exposure and no new `portfolio` container.
   Costs a join and handling of orphans.
3. One CV JSON document (smallest change). Fails the per-item switch and AI grounding, and every
   edit happens twice.

Engines considered: pdfkit (chosen), pdf-lib (no text wrapping, last release 2021),
@react-pdf/renderer (ESM, heavier, less baseline control), headless Chromium (size, cold start,
memory).

### Consequences

Positive

- No change to public read paths. Drafts never leave the admin.
- Pure, testable layout. No native or browser binaries.
- Downloads are served by Blob with no function in the path. Rollback is a copy.

Negative and trade-offs accepted

- Joins and orphan handling across two databases.
- DejaVu Sans differs slightly from Verdana unless the owner licenses Verdana.
- A second LLM integration built on raw HTTPS, kept in line with the chatbot.

Follow-ups and what to watch

- Spike numbers (package size, render time, line-break diff).
- RU charge on `personal`.
- AI cost against the daily cap.

### Revisit when

- CV-only items should appear on the site.
- Several CV variants are needed.
- Functions move to a bring-your-own app where Chromium is viable.
- `personal` needs more throughput.

## Unrelated observations (reported, not part of this change)

- `api/manage/index.js:17-18` says the route is limited to the admin role in
  `staticwebapp.config.json`, but `staticwebapp.config.json:19-22` allows `anonymous` on
  `/api/*`. `requireAdmin` is the real guard, and it holds. The comment is wrong.
- CLAUDE.md lists `ANTHROPIC_API_KEY` as used by the AI quote drafter (PR 1b), which was never
  built.
- `api/shared/cosmos.js:7-9` and `:18` still describe 1,000 RU/s shared, while the database was
  cut to 600 RU/s.

Sources: [SWA managed function timeout (Microsoft Q&A)](https://learn.microsoft.com/en-us/answers/questions/544714/swa-azure-function-backend-returns-500-after-45-se),
[SWA managed API size (GitHub issue)](https://github.com/Azure/static-web-apps/issues/214),
[SWA plans](https://learn.microsoft.com/azure/static-web-apps/plans),
[pdfkit on npm](https://npmjs.com/package/pdfkit), [pdfkit repo](https://github.com/foliojs/pdfkit),
[Verdana alternatives](https://fontalternatives.com/alternatives/verdana/for/documents/),
[Claude structured outputs guide](https://r43lab-site.pages.dev/blog/claude-structured-outputs).

## Owner decisions, 2026-11-02

- D1 References: "Available upon request". No referee details stored.
- D2 Font: DejaVu Sans (spike checks line breaks against the reference).
- D3 Quirks: clean them up. Same layout and sections, one date format, one bullet indent.
- D8 Phone and nationality: keep. Owner: the generated CV must look like the current CV; it simply grows as new things are added.
- D5 / publish (changes the design): new site items go ON the CV by default. Projects: Claude drafts the CV lines, owner taps Approve once, then the PDF rebuilds and the public download updates automatically. Jobs and certificates with no AI text update straight away. No manual Publish step needed for normal updates (keep history and rollback).
- Open, defaults taken: D4 show-on-CV switch in the CV tab and in each item's form; D6 daily AI cap 30, model via env; D7 stable URL cv/illona-addae-cv.pdf plus /cv redirect; D9 personal.cv container + Blob cv (public) / cv-archive (private): owner approves before creation; D10 keep manual resume upload as override; D11 warn (not block) past 3 pages.
- Owner to confirm ANTHROPIC_API_KEY is set in Azure (no code uses it yet).

## Built: CV store and admin API (PR "S")

Where the code differs from sections 7.2 and 7.3, the code is current:

- Partition `/scope` = `"me"`, as in `finance`. Records use `kind` (`profile`, `entry`,
  `version`), not `type`. The store is `api/shared/personal.js`, shared with finance.
- Concurrency follows finance: one `cv-version` document, and every write sends the `version`
  that `load` returned (409 when stale), instead of a per-record etag.
- Profile lists (awards, co-curricular, skills) keep CV order as array order, with no `order`
  field. References store only `{ mode: "on-request", text }`; no referee rows (D1).
- A site item with no entry is on the CV (D5). Those items come first in their section, in the
  site's order, then entries by `order`. A new entry goes to the top of its section. The one
  exception is an education row with `isVisible: false`, which stays off until shown.
- `setShown` and `reorder` create the entry for a site item that has none. `reorder` answers 409
  when the ids are not the section as loaded. `deleteEntry` removes CV-only entries and orphans;
  for a live site item it answers 409 (hide it instead).
- `saveEntry` takes `approved` text written by the owner, which counts as approved. It never
  takes a draft. `load` returns `{ profile, entries, sources, warnings, version }`; publish and
  AI fields come with their PRs.
- The `cv` container is created by the first `/api/cv` call after deploy (D9).

## Built: CV tab and preview (PR "T")

Where the code differs from sections 7.3 and 5 (Q6), the code is current:

- `load` also returns `sections`: per section, `{ id, show, orphan }` in CV order with orphans
  last, built by `sectionItems` in `resolve.js`. The tab lists and reorders from it, so CV order
  is decided in one place.
- `preview` answers 422 only when the CV would be empty (no name and no item in any list). It
  refuses a PDF over 2 MB with a 500. Its warnings are the join's (`no-profile`, `orphan`,
  `waiting-for-approval`) then the layout's (`header-overflow`, `link-scheme`, `overflow`,
  `pages`), each as `{ code, entryId, message }`.
- The tab has three views: Sections, Profile and Preview. Awards, co-curricular activities and
  skills lines are edited in Sections, where they sit in CV order beside the other sections, and
  are saved with the profile. Profile holds the header, links and footnotes; references are shown
  as the fixed "Available upon request".
- There is no per-record check: every write sends the store version from `load`, as in finance.
  The AI draft button (PR 4) goes beside the "Waiting for approval" badge on project rows.

## AI drafts (PR 4): provider changed, owner approval 2026-12-05

Where this differs from section 7.4, this section is current.

- **Provider.** Any OpenAI-compatible chat completions API instead of Anthropic. The owner
  has a Gemini free-tier key, so Gemini is the default. Settings (Azure application settings):
  - `CV_AI_API_KEY`: the key. Missing means AI is off: `load` reports `ai.enabled: false`,
    the tab hides the button and `draft` answers 503. The owner writes bullets by hand.
  - `CV_AI_BASE_URL`: default `https://generativelanguage.googleapis.com/v1beta/openai/`.
  - `CV_AI_MODEL`: default `gemini-3.8-flash` (stable on 2026-12-05).
  - `CV_AI_REASONING_EFFORT`: default `low`, the lowest that model accepts; thinking can't be
    turned off on Gemini 3 and later. Empty sends no `reasoning_effort`, for providers that
    don't take it.
  - `CV_DRAFT_DAILY_CAP`: default 30.
- **JSON.** Gemini's OpenAI endpoint doesn't document `response_format` JSON modes, so the
  prompt asks for one JSON object and the server parses it strictly (a code fence around it
  is allowed), validates it, and asks once more if it fails. A second failure is a 502 with
  "The AI's answer couldn't be used. Try again." Nothing unvalidated is stored.
- **Tokens.** `max_tokens` 4,000, because thinking tokens count toward it on Gemini and an
  800 cap could leave no room for the answer. Input stays under 12,000 characters.
- **Grounding.** For a site project the server reads the full `projects` record and its
  `project_case_studies` row by id (the CV site reader only carries title, year, role and
  status). For a CV-only project it uses the entry's title and `sourceNotes`. Up to two
  approved project entries are sent as style examples. No profile or contact data is sent.
- **The cap is reserved before the call.** `draft` checks the screen's version, counts the
  draft in the `cv-ai-usage` document in the same versioned write, and only then calls the
  model. Parallel clicks: one write wins, the rest get 409 before any call, so the cap can't
  be bypassed. A failed call still counts. The day is the UTC date, which is Ghana's.
- **Saving the draft.** After the call the server reads the store again and puts only the
  `draft` field onto the entry as it is now, so edits made during the call are kept. If the
  project has gone, the draft is dropped with a 404. A site project with no entry gets one,
  shown, as `setShown` does.
- **Approve and discard.** `approveDraft` takes the edited role line and bullets, stores them
  as `approved`, and clears `draft`. `discardDraft` clears `draft`. Publishing after approval
  (owner decision D5) comes with PR 5.
- **Data.** Only project text that is already public on the site, or the owner's own notes
  for a CV-only project, goes to the provider. Google may use free-tier inputs to improve its
  products, which the owner accepted for public text.

## Built: AI drafts (PR 4)

Built as the section above describes, with these details settled in the code:

- `api/shared/cv/draft.js` holds the settings, prompt, answer checks and the call;
  `api/cv/actions.js` adds `draft`, `approveDraft` and `discardDraft`.
- `draft` is also limited to 3 calls a minute per instance, on top of the daily cap.
- Contact fields (`email`, `phone`, `lines`, `links`, `address`) are dropped from the facts by
  name before anything is sent, even if a record carries them.
- Saving the draft after the call retries once if another write landed in between.
- The case-study lookup filters `project_case_studies` on `projectId`, its partition key, and
  passes no partition key option; Cosmos routes the filter to that one partition.
- The tab shows "AI drafts today: N of cap" on the Projects card and "No AI drafts left today."
  in place of the button once the cap is reached. A draft opens as an editable form marked
  "Written by AI. Check every line before approving."; Approve drops empty bullets.
- `CLAUDE.md` lists the settings. `ANTHROPIC_API_KEY` is marked unused.

## Import the current CV and a clearer CV tab (PR 4b), owner approval 2026-12-05

Why: the owner opened the CV tab, found the Profile empty and every project "Waiting for
approval", and expected the CV she already has to be there. Section "Migration of content"
planned 30 to 60 minutes of typing; nothing on screen said so. This replaces that step.

Approaches considered: (A) import the current PDF, then review; (B) keep manual entry with a
guided checklist. The owner picked A. Both get the clarity fixes below.

### Flow

1. While the profile has no name, the CV tab opens with a **Get started** panel: "Import my
   current CV (PDF)" or "Fill it in myself".
2. The owner picks a PDF from her computer. The browser reads its text with pdf.js (loaded only
   on that click). The file is never uploaded or stored. A PDF with no text (a scan) gets "This
   PDF has no text to read. Fill it in yourself, or export the CV as a PDF from Word or Docs."
3. The browser sends the text to `/api/cv` action `importPreview`. The server:
   - checks the version and reserves one draft from the daily cap, as `draft` does;
   - takes contact details out itself: every line holding an email address, a phone number or a
     link is removed from the text and returned as header contact lines and links. These lines
     never reach the provider;
   - sends the rest to the provider once and validates the answer strictly. No retry: the call
     has to fit in the 45 s SWA proxy limit, so the timeout is 38 s and a bad answer is a 502
     "The AI's answer couldn't be used. Try again.";
   - matches each item to a site record (education and experience by organisation, projects and
     certifications by title, case and punctuation ignored) and returns the proposal. Nothing is
     stored.
4. A **"Here's what we found"** screen lists the header and every item by section, each with a
   tick box (ticked by default) and a note: "Matches your site's X" or "New, CV only".
5. **Add to my CV** sends the ticked items to action `importApply`, which re-validates
   everything and writes in one batch:
   - profile: fills only empty fields and empty lists; nothing already saved is replaced;
   - an item matching a site record: its entry gets the imported text as a **draft** (experience
     and projects) unless it already has approved text; site fields aren't overridden;
   - a new item: a CV-only entry with its fields, plus the text as a draft for experience and
     projects;
   - the import never deletes anything. Running it twice adds nothing that is already there
     (items match the earlier CV-only entries by the same rule).
6. The owner then approves each draft in place. Experience rows get the same draft editor as
   projects, without the "Draft with AI" button.

### The clearer tab

- A checklist at the top: 1 Your header, 2 Projects need CV text (N left), 3 Preview, 4 Publish
  (PR 5). Each step links to its view or row.
- "Waiting for approval" becomes "Needs CV text". The "Site" badge reads "From your site", with
  a short explanation once under the section title.
- Up, Down and Edit use the bordered button style.
- "Save your name in Profile first" becomes a link to the Profile view.

### Limits and data

- Text sent to the provider is capped at 20,000 characters; `max_tokens` 12,000.
- One import counts as one draft against `CV_DRAFT_DAILY_CAP`.
- The CV text minus contact lines goes to the provider (Google free tier may use it to improve
  its products). The owner accepted that on 2026-12-05; CV content is public once published.
- New dependency: `pdfjs-dist` (Mozilla), admin bundle only, loaded on demand.

## Built: CV import (PR 4b)

Built as the section above describes, with these details settled in the code:

- `src/utils/pdfText.ts` reads the PDF in the browser (`pdfjs-dist` 6.5.438, its own chunk,
  loaded on the import only). Files over 10 MB are refused, and only the first 10 pages are read. Link addresses behind
  link text are added on their own lines so the server can take them out with the contact lines.
- `api/shared/cv/importer.js` takes out contact lines and links (`splitContacts`), sends the rest
  once and checks the answer (`parseImport`). An answer that still holds an email address or a
  phone number is refused. A phone number is 9 to 15 digits starting with +, 0 or a bracket, or
  reading 555-123-4567; year ranges and other numbers are not. `http:` links become `https:` and
  one of each page is kept. A bare address is taken out only when it is a LinkedIn or GitHub
  profile or alone on its line. Overlong values are shortened with "…" rather than refused. Dashes in
  bullets and role lines become commas; a range between digits keeps its dash.
- `api/shared/cv/importMatch.js` matches items. CV-only entries are tried before site records, a
  record whose degree or role matches exactly is taken first, then the one sharing the most words,
  and no record is matched twice, so two degrees at one school match two records. When two
  records share a name and neither fits, the item stays new rather than guessing.
- `importPreview` takes 200 to 40,000 characters and shares the `draft` rate limit.
  `importApply` matches again on the server, adds at most 89 items in one batch, keeps an
  existing draft as well as approved text, and keeps the CV order (new items go above the rest
  in the order the CV has them).
- The header's location from the AI is put first among the header lines. With no name from the
  CV or saved already, apply adds the items and leaves the profile for the owner to fill.
- On the review screen the profile lists (skills, awards, co-curricular, footnotes) are ticked as
  whole lists; an item matching an earlier CV-only entry reads "Already on your CV as X".
- Choosing a view pill leaves the Get started panel. The checklist opens Profile on the name
  field, and step 2 goes to the first project that needs CV text.
- Experience drafts have an optional role line; projects still need one.

## Publish, history and rollback (PR 5), owner approval 2026-12-05

Why: the CV can be built and previewed, but nothing reaches the public link yet. The owner
decided on 2026-11-02 that normal updates need no Publish button (D5). On 2026-12-05 she chose
which changes trigger a rebuild: everything that affects the PDF. She also approved creating the
Blob containers `cv` (public read) and `cv-archive` (private) (D9).

Approaches considered for the trigger:

- (A) Everything: CV tab changes and site edits in the other admin tabs.
- (B) CV tab only, with an "update the CV" banner when the site changes.
- (C) A manual Publish button only.

The owner picked A.

### Flow

1. **First publish is manual.** A new **Publish** view shows the current state. **Publish my
   CV** (confirmed) builds the PDF and puts it at the public link. This first publish turns on
   automatic updates. The owner checks it against her current PDF first (section 8).
2. **Automatic updates.** Once on, the PDF rebuilds after every change that affects it:
   - in `/api/cv`: `saveProfile`, `saveEntry`, `setShown`, `reorder`, `deleteEntry`,
     `approveDraft`, `importApply`;
   - in `/api/manage`: creating, editing or deleting a row in `projects`, `journey`,
     `education` or `certifications`.

   A project still waiting for approval stays off the PDF until approved, as in the preview.

3. **One rebuild.** Resolve and render as `preview` does, then work out the PDF's SHA-256.
   - The same hash as the current version: nothing is written. This happens when a change
     doesn't alter the PDF, such as a hidden item or a site field the CV doesn't use.
   - Otherwise, in the order of section 7.5:
     - archive `cv-archive/v0007-20261205.pdf` (create only);
     - move the pointer with IfMatch;
     - overwrite `cv/illona-addae-cv.pdf` (`Cache-Control: public, max-age=300`,
       `application/pdf`, `inline; filename="Illona-Addae-CV.pdf"`);
     - mark it synced.
4. **A failed rebuild never fails the save.**
   - The change the owner made is kept and the failure is logged.
   - The publish record notes the version is behind, and the CV tab shows "Your public CV is
     behind. Update it now", which runs the same rebuild.
   - Two rebuilds at once: the one that loses the pointer swap reads again and retries once.
5. **History.** The Publish view lists every version: number, date, pages and what triggered it
   ("You published", "Approved Clinic Scheduler", "Edited a project"). Each version has:
   - **Open**: a short-lived read link to the private archive;
   - **Roll back**: confirmed; writes that version over the public file and moves the pointer.

   History is never rewritten. A rollback also **pauses automatic updates**, so the next edit
   doesn't undo it. The view says so and offers "Turn automatic updates back on". The owner can
   also pause them by hand.

### Data and limits

- The publish pointer (`cv-publish`) and version records (`cv-pub-0007`) are written with their
  own etags, like the AI usage counter. A rebuild therefore never makes an open CV tab stale.
- Blocking rules: an empty CV is refused (422). More than 3 pages only warns (D11).
- The rebuild adds the render plus two small uploads to the save it follows. That's well under
  the 45 s proxy limit; `preview` already renders in production.
- The containers are created on the first publish if missing: `cv` with public read for blobs
  (no listing) and `cv-archive` private. Settings: `CV_BLOB_CONTAINER` (default `cv`) and
  `CV_ARCHIVE_CONTAINER` (default `cv-archive`), using the existing `AZURE_STORAGE_*` account.
- Non-goals here:
  - deleting versions;
  - the site link and the `/cv` redirect (PR 6);
  - fonts from Blob (they ship with the code).

## Built: publish (PR 5)

Built as the section above describes, with these details settled in the code:

- History lives inside the pointer document (`cv-publish`), newest first and capped at 500, not
  in separate `cv-pub-NNNN` records. A new version and its history line land in one etag-checked
  swap, so neither can exist without the other.
- A rebuild runs only when the resolved CV changed: `contentHash` hashes the CV as it would
  print (with the renderer revision), not the PDF bytes, which differ on every render.
- A new version number is the highest in the history plus one. Archive names carry a random
  tag (`v0007-20261205-3fa9c1.pdf`), so an attempt that loses its pointer swap leaves an unused
  private file rather than a name the next attempt needs. Two rebuilds at once retry up to three
  times; only the newest version writes the public file.
- `synced` always records the version the public file holds, written after each upload. A
  rollback moves the pointer first and uploads second, so a rebuild running at the same time
  either stops or shows up as behind; it never silently undoes the rollback.
- "Update it now" (`updatePublic`) puts the live version at the public link. While paused it
  does only that, so a rollback stays; otherwise it also publishes any change. A manual publish
  with nothing changed still clears "behind" and turns automatic updates back on.
- An automatic rebuild gives up after 20 seconds and marks the CV behind, so a save answers
  well inside the 45 s proxy limit.
- When the archive is written but the public file is not, the save still succeeds and the tab
  shows "Your public CV is behind" with Update it now.
- `/api/cv` rebuilds after `saveProfile`, `saveEntry`, `setShown`, `reorder`, `deleteEntry`,
  `approveDraft` and `importApply`, never after drafting or discarding. `/api/manage` rebuilds
  after a project, job, degree or certificate is added, edited or deleted.
- The rollback and open-version actions take the version as `number`; `version` stays the
  store's write token like every other action. An old version opens through a read link that
  lasts ten minutes.
- The public link carries `?v=<current>` in the admin so a cached older copy isn't shown; the
  file itself is cached for five minutes.

## Automatic project text (PR 5b), owner approval 2026-12-05

### Why

The owner wants the CV to follow her site with no manual step. Jobs, degrees and certificates
already do, but a project only goes on the CV once it has approved text (a role line and
bullets). So every new project waited as "Needs CV text" until she drafted and approved it.

### Decisions (owner, 2026-12-05)

- When a project is saved, the AI writes its CV text from that project's own details, and the
  text goes live with no approval step. She picked this over "use the site summary as is" and
  over "AI writes it, I approve".
- A project whose text she wrote or approved herself is never rewritten.
- A one-time button writes the text for the projects she already has.
- AI-written text is labelled "Written by AI" in the CV tab until she edits it or marks it
  checked.

### Approaches

- **A. Write the text in the save that changed the project (chosen).** `/api/manage` already
  rebuilds the CV after a project save, so the text is written just before that rebuild, and
  the new project appears in the same save. Costs: the AI call is on the save path, so it gets
  a short deadline; the save itself never fails because of it.
- **B. Write the text during every rebuild for any project missing it.** One code path, but a
  rebuild could make up to 16 AI calls, too slow for the 45 s limit.
- **C. A scheduled job.** Nothing in this app runs on a schedule except the maintenance cron,
  and a delay of minutes to hours is the opposite of what she asked for.

### Design

- A shared step, `writeProjectText`, drafts the text for one project with the existing prompt
  and checks, and stores it as approved text marked `by: "ai"`, with a hash of the facts it was
  written from (`factsHash`).
  - It is skipped when:
    - the AI isn't set up;
    - the entry is hidden;
    - the entry has approved text without `by: "ai"` (hers);
    - the facts hash is unchanged.
  - It counts against the daily AI cap like a manual draft, and stops quietly at the cap.
  - It writes the entry on its own etag, like the usage counter, so the CV tab open in another
    window doesn't go stale.
  - A pending manual draft on the entry is left alone.
- **`/api/manage` triggers.** After a project is added or edited, or its case study is added or
  edited, `writeProjectText` runs with a 12 s deadline, then the existing CV rebuild runs. A
  failure is logged; the project stays "Needs CV text" until the next save.
- **CV tab:**
  - A projects-section button, "Write CV text with AI for N projects", runs the new action
    `writeWithAi` once per waiting project in turn. It shows "Writing 3 of 16…" in the live
    region and stops at the cap or on an error.
  - When the loop finishes, if the CV is published, it calls `updatePublic` once, so the run
    makes one new version, not sixteen.
  - Rows with AI text show a "Written by AI" badge and a "Mark as checked" button (action
    `confirmText`).
  - Editing or approving the text herself also clears the badge, because `parseApproved`
    stores no `by`.
- **Not changed:**
  - manual "Draft with AI" stays as it is;
  - experience entries keep using the site's achievements;
  - deleting a project needs no text.

### Limits

- Time on a project save: the AI step gets 12 s, the rebuild 20 s and the "behind" mark 5 s,
  so the slowest case stays under the 45 s proxy limit. `gpt-4o-mini` answers in a few
  seconds.
- Cost: at most the daily cap (30) AI calls a day across drafts, imports and automatic text.

## Built: automatic project text (PR 5b)

Built as the section above describes, with these details settled in the code:

- `writeProjectText` lives in `api/shared/cv/autoText.js`, with the helpers it shares with the
  manual draft (`draftSubject`, `reserveDraft`, `examplesFor`, `usedToday`). It reports what it
  did as a status (`written`, `kept`, `unchanged`, `hidden`, `off`, `capped`, `gone`, `failed`)
  and never throws for an AI failure or the cap.
- The facts hash covers what the AI reads: the project's own fields and its case study. Saving
  a project without changing any of them (a featured flag, say) makes no AI call and spends
  nothing.
- `/api/manage` writes the text once per save. The admin saves a project in two requests (the
  project, then its case study) and marks the first `?cvText=later` when the second follows,
  so the AI runs on the case study request with all the facts (named "Edited a project").
  Without a case study it runs on the project request. Deleting a project or a case study asks
  for nothing: a project's case study is deleted just before the project.
- The 12 s limit covers the whole text step on a save (reads and writes too), not only the AI
  call.
- The AI's own text is never used as a style example; only her text is, so it can't drift by
  copying itself.
- The AI's warnings (claims it couldn't ground) are kept with its text and shown on the row
  under "Written by AI", with "Read it, then mark it as checked."
- A bulk run and a project save reserving the daily count at the same moment both get a slot
  (the loser re-reads and retries); a manual "Draft with AI" double click still makes one call.
- `writeWithAi` has its own per-instance limit of 20 a minute, because the shared drafting
  limit (3 a minute) would stop a bulk run at the fourth project. The daily cap is still the
  real limit. It answers 429 at the cap, 502 when the AI fails and 503 when it isn't set up.
- The bulk button lists only shown site projects with no CV text; CV-only projects have no
  site page to write from and keep "Draft with AI". It hides once today's AI use is spent. A
  stopped run says how far it got ("Wrote 3 of 16.") and still makes its one public update.
- "Mark as checked" (`confirmText`) drops `by`, `factsHash` and `warnings`. Saving the entry's edit form
  does the same, even with the text unchanged: the form shows the text, so saving it counts as
  checking it.

## The site's CV link (PR 6), owner approval 2026-12-05

### Why

The CV is published to a fixed public file, but the site's Download CV buttons still point at an
old Google Drive file unless a CV is uploaded by hand in About → Resume. The owner wants the site
to serve the CV that updates itself.

### Design

- **Container fix.** Azure Blob container names need 3 to 63 characters, so the public
  container's default `cv` was refused and the first publish would have failed. It is now
  `cv-public`, and the public file is
  `https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf`.
- **`/cv`.** `oceaniccoder.dev/cv` redirects (302) to that file, from `staticwebapp.config.json`.
  It is a stable address to put on LinkedIn or in emails.
- **About → Resume.** A "Use my published CV" button fills the CV link with `/cv`; Save keeps it
  like any other link. Uploading a PDF or pasting a link still overrides it.
- **Fallback (builder's call).** The site's Download CV buttons use the About CV link and fall
  back to the old Drive file when it is empty. The fallback stays: before the first publish `/cv`
  has no file behind it, so making it the default would break the button. The owner switches by
  pressing "Use my published CV" after publishing.
- **Import.**
  - While a CV is read, the file's name is shown ("Reading Illona-CV.pdf…"), because the
    browser's own file box empties itself.
  - The privacy note names the AI service that is set (`load` returns its name, worked out
    from `CV_AI_BASE_URL`). The Google free-tier warning shows only for Gemini.
  - Checklist step 1 offers "Import my CV" while the header is empty, after "Fill it in myself".
