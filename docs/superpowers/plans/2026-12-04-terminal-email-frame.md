# Terminal Email Frame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every OceanicCoder email gets a dark ocean header (dark logo, document reference, tech-logo pattern) and a "prompt" footer line, changed in one place: `shell()`.

**Architecture:** A committed Node script draws three PNGs with `sharp` into `public/images/email/`. `shell()` in `api/shared/email/ui.js` swaps the white letterhead for the ocean band and adds the footer line; no call site changes. Tests that pinned the old logo URL move to the new one.

**Tech Stack:** Node 26, CommonJS in `api/`, `sharp` 0.35.5 (in `api/node_modules`), `react-icons` 5 (root, for Simple Icons paths), Vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-04-terminal-email-frame-design.md`

## Global Constraints

- Band colour `#04333B` (`OCEAN`), set as `bgcolor` and background; dark mode lifts it to `#0b4f5c` through the existing `[bgcolor="#04333B"]` rule.
- Reference text `#7dd3e0` (`C.tealLight`): 7.96:1 on `#04333B`, 5.36:1 on `#0b4f5c`. Both pass AA; no extra dark rule needed.
- Images served from `https://oceaniccoder.dev/images/email/`: `logo-dark.png`, `header-tech.png`, `footer-prompt.png`.
- Logo 140×40 display, `alt="OceanicCoder"`. Pattern 640×300 drawn, shown at 320×150, `alt=""`. Footer mark 44×44 drawn, shown 22×22, `alt=""`.
- Footer copy, exact: `<strong>The prompt</strong>: ready for whatever you need next.`
- Pattern logos and colours, exact order: React `#61DAFB`, TypeScript `#3178C6`, Node.js `#5FA04E`, NestJS `#E0234E`, Next.js `#FFFFFF`, Tailwind `#06B6D4`, PostgreSQL `#699EFF`, MongoDB `#47A248`, Docker `#2496ED`, Git `#F05032`, Flutter `#54C5F8`, Appwrite `#FD366E`. Code characters `</>`, `{ }`, `>_` (boxed), `=>` in `#7dd3e0`. Two logos, then one code character. No rings, dots or `#!`.
- No change to any email's body, subject, text part, recipients, or `shell()`'s parameters.
- Commits: `type(OC-0): summary`, no AI attribution.

## Review Focus

- `meta` with a number holding HTML (`<b>`): escaped in the header. Test in Task 2.
- `meta` with a label but no number, or `meta` undefined: no reference row, no stray `·`. Test in Task 2.
- Images off: the header still shows the reference as text and the band colour; the logo's `alt` reads "OceanicCoder". Checked by the `alt` assertions in Task 2 and the images-off screenshot in Task 4.
- Phone width 390: the pattern shrinks and nothing scrolls sideways. Checked in Task 4 (`scrollWidth`).
- Gmail dark mode inverts text: the reference sits inside `onDark()` so it stays light. Test in Task 2.

---

### Task 1: Email image build script and the three PNGs

**Files:**

- Create: `scripts/email/build-email-images.mjs`
- Create: `public/images/email/logo-dark.png`, `public/images/email/header-tech.png`, `public/images/email/footer-prompt.png`

**Interfaces:**

- Produces: the three PNGs at the paths above (Task 2 links to them by URL).

Port from the throwaway `scratchpad/email-samples/build-tech.mjs` (pattern) and `build-patterns.mjs` (footer `prompt` glyph). Its loader parses `react-icons/si/index.js` `GenIcon` JSON with a regex; keep that.

- [ ] **Step 1: Write `scripts/email/build-email-images.mjs`**

No arguments. Loads `sharp` with `createRequire(new URL("../../api/package.json", import.meta.url))("sharp")` and reads `node_modules/react-icons/si/index.js` from the repo root. Writes to `public/images/email/`.

- `logo-dark.png`: `public/images/logo/Oceaniccoder-logo@3x.png` (336×97) recoloured to solid `#eef6ff`, keeping its alpha. That is the colour the navbar's dark filter (`brightness-0 invert sepia saturate-[5] hue-rotate-[175deg]`) produces; it was measured from a browser render. Use sharp: a `#eef6ff` canvas of the same size with the logo's alpha channel joined (`extractChannel(3)` → `joinChannel`). Header comment says where the colour came from.
- `header-tech.png`: the grid from the sample: 4 rows, row height 75, step 92, icon size 40, row x start `236` (odd rows `-46`), while `x <= 640 - 40`. Cells from the Global Constraints list, mixed two logos then one code character (`codes[Math.floor(i / 2) % 4]`).
- `footer-prompt.png`: the boxed `>_` glyph in `#0C8599` (`C.teal`), 44×44.
- Run each through `.png({ palette: true })` to keep them small.

- [ ] **Step 2: Run it and check the outputs**

Run: `node scripts/email/build-email-images.mjs && node -e 'const s=require("./api/node_modules/sharp");for(const f of ["logo-dark","header-tech","footer-prompt"])s("public/images/email/"+f+".png").metadata().then(m=>console.log(f,m.width,m.height))' && ls -la public/images/email`
Expected: `logo-dark 336 97`, `header-tech 640 300`, `footer-prompt 44 44`; each file under 25 KB.

- [ ] **Step 3: Look at the three PNGs** (Read them as images). Nothing clipped at the right edge; Next.js white; code characters teal.

- [ ] **Step 4: Lint and format the script**

Run: `npx eslint scripts/email/build-email-images.mjs && npx prettier --check scripts/email/build-email-images.mjs`
Expected: no errors (run `prettier --write` first if needed).

- [ ] **Step 5: Commit**

```bash
git add scripts/email/build-email-images.mjs public/images/email/logo-dark.png public/images/email/header-tech.png public/images/email/footer-prompt.png
git commit -m "feat(OC-0): add tech-logo email header images and their build script"
```

---

### Task 2: Ocean header and prompt footer in `shell()`

**Files:**

- Modify: `api/shared/email/ui.js` (`LOGO`, `letterhead()`, `shell()`, `DARK_CSS`)
- Test: `api/shared/email/ui.test.js`
- Modify tests that pin the old logo: `api/send-payment-confirmation/send-payment-confirmation.test.js:18`, `api/create-booking/create-booking.test.js:287`, `api/newsletter-signup/newsletter-signup.test.js:11`, `api/send-invoice/send-invoice.test.js:50`, `api/send-message-reply/send-message-reply.test.js:13`, `api/paystack-webhook/emails.test.js:16`, `api/send-inquiry-status/send-inquiry-status.test.js:10,35`, `api/send-newsletter/send-newsletter.test.js:22`

**Interfaces:**

- Consumes: Task 1's image paths.
- Produces: `shell({ preview, body, reason, meta })`, same signature and return (a full HTML string).

- [ ] **Step 1: Write the failing tests** in `ui.test.js`, replacing the old `oc-logo` assertions (lines ~100-106):

```js
const IMG = "https://oceaniccoder.dev/images/email/";
describe("frame", () => {
  const html = ui.shell({
    preview: "p",
    body: "<p>x</p>",
    reason: "r",
    meta: { label: "Quote", number: "Q-2026-0007" },
  });
  it("puts the dark logo and the tech pattern on an ocean band", () => {
    expect(html).toMatch(/<td bgcolor="#04333B"[^>]*border-radius:14px 14px 0 0/);
    expect(html).toContain(`src="${IMG}logo-dark.png" width="140" height="40" alt="OceanicCoder"`);
    expect(html).toContain(`src="${IMG}header-tech.png" width="320" height="150" alt=""`);
    expect(html).not.toContain("Oceaniccoder-logo@3x.png");
    expect(html).not.toContain("oc-logo");
  });
  it("shows the reference under the logo, kept light in Gmail", () => {
    expect(html).toMatch(/class="gmail-screen"[\s\S]*Quote[\s\S]*Q-2026-0007/);
    expect(html).toContain('<span aria-hidden="true">');
  });
  it("escapes the reference", () => {
    const h = ui.shell({ body: "", meta: { label: "<l>", number: "<n>" } });
    expect(h).not.toMatch(/<l>|<n>/);
    expect(h).toContain("&lt;n&gt;");
  });
  it("leaves the reference out without a number", () => {
    for (const meta of [undefined, { label: "Quote" }]) {
      expect(ui.shell({ body: "", meta })).not.toContain('<span aria-hidden="true">');
    }
  });
  it("ends with the prompt line", () => {
    expect(html).toContain(`src="${IMG}footer-prompt.png" width="22" height="22" alt=""`);
    expect(html).toContain("The prompt</strong>: ready for whatever you need next.");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run api/shared/email/ui.test.js`
Expected: the five `frame` tests FAIL (old letterhead).

- [ ] **Step 3: Implement in `ui.js`**

- `LOGO` becomes `${SITE}/images/email/logo-dark.png`; add `PATTERN` (`header-tech.png`) and `PROMPT_MARK` (`footer-prompt.png`) beside it.
- `letterhead(meta)` returns a two-cell table: left cell (`vertical-align:middle`, ~180px wide) holds the logo `<img>` (`display:block;height:40px;width:auto;max-width:140px;border:0`), then, only if `meta?.number`, a `div` (`margin-top:12px`) wrapped in `onDark()`: label in `LABEL` style, then `<span aria-hidden="true"> · </span>`, then the number (`FONT`, 14px, bold, `font-variant-numeric:tabular-nums`), all `color:${C.tealLight}`, everything through `esc()`. Right cell (`align="right"`, `padding:0`) holds the pattern `<img>` at `width="320" height="150"`, style `display:block;border:0;width:100%;max-width:320px;height:auto`.
- In `shell()`, the header `<td>` becomes `<td bgcolor="${OCEAN}" style="${keepDark(OCEAN)};border:1px solid ${OCEAN};border-radius:14px 14px 0 0;padding:18px 0 18px 28px">`. Move `OCEAN`/`keepDark` above `letterhead` so they're defined before use.
- In the footer `<td>`, before the site link: a one-row table (`margin-bottom:10px`): a 22px cell with the `PROMPT_MARK` `<img>` (`padding-right:8px`), then a `font-size:12px;color:${C.ink3}` cell with `<strong style="color:${C.ink}">The prompt</strong>: ready for whatever you need next.`
- In `DARK_CSS`, delete the `.oc-logo{...}` rule.

- [ ] **Step 4: Run the ui tests**

Run: `npx vitest run api/shared/email/ui.test.js`
Expected: all PASS.

- [ ] **Step 5: Move the sender tests to the new logo**

In the nine files listed, replace `"Oceaniccoder-logo@3x.png"` with `"images/email/logo-dark.png"`. Rename the `send-invoice` test title's "letterhead" to "header".

- [ ] **Step 6: Run every api test**

Run: `npm ci --prefix api --ignore-scripts && npx vitest run api`
Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add api
git commit -m "feat(OC-0): give every email the ocean header and prompt footer"
```

---

### Task 3: Catalog sample date and catalog-wide header check

**Files:**

- Modify: `api/shared/email/catalog.js` (`bookingSample.preferredDate`, and the two booking subjects built from it)
- Test: `api/shared/email/catalog.test.js`

**Interfaces:**

- Consumes: Task 2's header markup.

- [ ] **Step 1: Write the failing test** in `catalog.test.js`:

```js
it.each(CATALOG.map((e) => [e.id, e]))("%s has the ocean header", (_id, e) => {
  const { html } = e.render();
  expect(html).toContain('bgcolor="#04333B"');
  expect(html).toContain("images/email/header-tech.png");
  expect(html).toContain("The prompt</strong>");
});
it("shows the booking's stored date in the header", () => {
  const { html } = findEmail("bookingConfirmation").render();
  expect(html).toMatch(/Booking[\s\S]{0,200}2026-10-15/);
});
```

- [ ] **Step 2: Run it to see the date test fail**

Run: `npx vitest run api/shared/email/catalog.test.js`
Expected: header tests PASS (from Task 2), the booking date test FAILS.

- [ ] **Step 3: Set `bookingSample.preferredDate` to `"2026-10-15"`** with a comment: production passes the stored `YYYY-MM-DD`. The catalog's subjects use the sample's field, so they follow.

- [ ] **Step 4: Run the catalog and admin Emails tab tests**

Run: `npx vitest run api/shared/email src/components/AdminDashboard/tabs/EmailsTab`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add api/shared/email/catalog.js api/shared/email/catalog.test.js
git commit -m "fix(OC-0): use the stored booking date in the email preview sample"
```

---

### Task 4: Visual check and quality gates

**Files:** none changed unless a check fails.

- [ ] **Step 1: Render previews.** Write each catalog email's HTML to the scratchpad with images pointed at the local `public/images/email/` files (replace `https://oceaniccoder.dev/images/email/` with a `file://` path), for `quoteSent`, `invoiceSent`, `inquiryReceivedAlert`, `bookingConfirmation`, `webhookFailed`.
- [ ] **Step 2: Screenshot** each with Playwright at 390 and 640, light and dark, plus one with images blocked (`route('**/*.png', r => r.abort())`). Expected: no `scrollWidth > innerWidth`; reference readable in every shot; with images off the band, reference and `alt` text show.
- [ ] **Step 3: Look at the screenshots** and fix anything off.
- [ ] **Step 4: Quality gates**

Run: `npm run type-check && npm run lint && npm run format:check && npx vitest run && npm run build`
Expected: all pass.

- [ ] **Step 5:** Then the `pre-pr-gate` skill (lanes: verification, code quality, security, accessibility, UI/UX with the screenshots, tests, compliance for emails), then the PR with the template.
