# Blog Phone Reading View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On phones (640px and below), a blog post shows the title, cover and opening line on the first screen. Headings are in Figtree, the body text is denser, and the chat pill no longer covers the text.

**Architecture:** This is CSS only for the article. Phone overrides go inside `@media (max-width: 640px)` in `blog.css` (head and cover) and `prose.css` (body). The chat launcher's words move into their own span so the article page can hide them visually and keep the accessible name.

**Tech Stack:** React 19, Vite, plain CSS with tokens from `src/redesign/redesign.css`, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-blog-phone-reading-design.md`

## Global Constraints

- Phone only: every new rule sits inside `@media (max-width: 640px)`. Tablet and desktop stay unchanged.
- Use tokens only (`var(--surface)`, `var(--text)`, `var(--font-body)`, `var(--gutter)` and so on): no raw hex, no new tokens, no new fonts.
- Links in the prose keep their underline.
- WCAG 2.2 AA in light and dark: a 44px back link, a 52px round launcher, and the launcher's accessible name stays "Ask about Illona".
- Respect `prefers-reduced-motion`. No new motion is added.

## Review Focus

- **A post whose body starts with a heading, list or code block:** only a first `p` or `blockquote` becomes the lede. The rule targets `> p:first-child, > blockquote:first-child` only.
- **A post with no cover image:** the head band still sits flush, and the prose starts 20px below the band. Check by eye in the browser.
- **Long unbroken titles or URLs at 390px:** no sideways scroll (`scrollWidth <= clientWidth`), checked in the browser.
- **Dashboard preview of a post** (shares `prose.css`): the phone rules only apply under 640px, so the desktop dashboard is unaffected. Check by eye.
- **Launcher on non-article pages** (home, projects): it keeps the full "Ask about Illona" pill. Covered by the CSS test's selector check plus a browser check.

---

### Task 1: Phone article styles (head, cover, prose)

**Files:**

- Modify: `src/redesign/code/blog.css`: add rules to the existing `@media (max-width: 640px)` block (around line 924) beside the `.bl-article-head` rule.
- Modify: `src/redesign/code/blog/prose.css`: add one new `@media (max-width: 640px)` block at the end.
- Test: `src/redesign/code/blog/phoneReading.test.ts` (new).

**Interfaces:** Produces nothing that other tasks consume.

- [ ] **Step 1: Write the failing test.** Read both CSS files with `readFileSync`, strip comments, and collect the text of every `@media (max-width: 640px)` block, with brace matching. The tests are:
  - `phone head uses Figtree at 30px`: the blog.css phone text matches `/\.bl-article-head h1\s*{[^}]*font:\s*600 30px\/1\.15 var\(--font-body\)/`.
  - `phone head is a full-bleed surface band`: `.bl-article-head {` inside the phone text contains `background: var(--surface)`.
  - `phone prose is 16.5px / 1.6`: the prose.css phone text matches `/\.bl-prose\s*{[^}]*font-size:\s*16\.5px[^}]*line-height:\s*1\.6/`.
  - `first paragraph or quote becomes a bold lede`: it contains `.bl-prose > p:first-child` and `.bl-prose > blockquote:first-child`, and the block includes `font: 600 18px/1.5 var(--font-body)`.
  - `phone h2 has no underline rule`: the `.bl-prose h2` phone rule contains `border: 0`.
  - `links keep their underline`: no phone block contains `text-decoration: none`.
  - `tokens only`: no phone block matches `/#[0-9a-fA-F]{3,8}\b/`.
- [ ] **Step 2: Run it and see it fail.** Run `npx vitest run src/redesign/code/blog/phoneReading.test.ts`. Expected: FAIL, with the assertions on the h1, the band and the prose.
- [ ] **Step 3: Add the rules** with the values in the spec's Design section:
  - blog.css phone block:
    - `.bl-article { padding-top: 8px }`
    - the head band, with margin `4px calc(-1 * var(--gutter, 20px)) 20px` and padding `22px var(--gutter, 20px)`
    - kicker
    - h1 (`max-width: none`, `letter-spacing: -0.02em`)
    - byline
    - cover, with `margin-bottom: 20px`
  - prose.css phone block:
    - body
    - `p` margin of 1em
    - lede
    - h2 and h3
    - `li` margin of 0.3em
    - `blockquote:not(:first-child)` box, with 12px radius, `var(--surface)` and `var(--text)`

  Check `--gutter` exists in `redesign.css`. If it doesn't, use the `.wrap` padding variable it does define, or `20px`.

- [ ] **Step 4: Run the test and see it pass.** Run the same command. Expected: PASS (7 tests).
- [ ] **Step 5: Commit.** `git add src/redesign/code/blog.css src/redesign/code/blog/prose.css src/redesign/code/blog/phoneReading.test.ts` and `git commit -m "feat(OC-0): blog posts read like an article on a phone"`.

### Task 2: Round chat launcher on article pages (phone)

**Files:**

- Modify: `src/redesign/code/chat/ChatDrawer.tsx:504-507`: wrap the words in `<span className="c-chat-launch-label">Ask about Illona</span>`.
- Modify: `src/redesign/code/chat/chat.css`: add to the existing `@media (max-width: 600px)` block, or to a new `max-width: 640px` block to match the article breakpoint (use 640px).
- Test: `src/redesign/code/chat/ChatDrawer.test.tsx` and `src/redesign/code/blog/phoneReading.test.ts`.

**Interfaces:** Consumes the `.bl-article` class from `CodeBlogPost.tsx`, which already exists.

- [ ] **Step 1: Write the failing tests.**
  - ChatDrawer.test.tsx, `launcher words sit in their own label span`: `launcher.querySelector(".c-chat-launch-label")` has the text content `"Ask about Illona"`, and the button's name is still `"Ask about Illona"`.
  - phoneReading.test.ts, `launcher shrinks only on article pages`: the chat.css 640px block contains a selector matching `/\.rd:has\(\.bl-article\)\s+\.c-chat-launch\b/`. Its label rule uses the sr-only pattern (`clip`, `width: 1px`) and does not use `font-size: 0`.
- [ ] **Step 2: Run them and see them fail.** Run `npx vitest run src/redesign/code/chat/ChatDrawer.test.tsx src/redesign/code/blog/phoneReading.test.ts`. Expected: FAIL on both new tests.
- [ ] **Step 3: Add the markup and CSS.**
  - Add the span in the TSX.
  - In the CSS, under `.rd:has(.bl-article) .c-chat-launch`:
    - Use `width`, `min-width` and `height` of 52px, `padding: 0`, `justify-content: center`, `border-radius: 999px` and `gap: 0`.
    - `.mono` gets `font-size: 17px` and `opacity: 1`.
    - `.c-chat-launch-label` copies the `.rd .sr-only` declarations from `redesign.css:197`.
- [ ] **Step 4: Run them and see them pass.** Run the same command. Expected: PASS. The existing `/^>_\s*Ask about Illona$/` assertion still passes.
- [ ] **Step 5: Commit.** `git add` the three files, then `git commit -m "feat(OC-0): the chat button stays out of the way while reading a post on a phone"`.

### Task 3: Verify in the browser and pass the gates

**Files:** none, unless a fix is needed.

- [ ] **Step 1: Quality gates.** Run `npm run type-check && npm run lint && npm run format:check && npm run build && npx vitest run`. Expected: no errors, and every test passes.
- [ ] **Step 2: Browser check.** Start `npm run dev`, then open `/blog/applying-for-funded-programmes-this-season` at 390, 768 and 1280 widths, in light and dark.
  - At 390, the title, cover and lede are on the first screen, `scrollWidth <= clientWidth`, and the launcher is round.
  - At 768 and 1280, the page looks the same as live.
  - The home page at 390 still shows the full pill.

  Posts are read from production `/api/data`. If local dev can't reach it, set `VITE_FUNCTIONS_BASE_URL=https://oceaniccoder.dev`.

- [ ] **Step 3: Accessibility.** Run axe on the post at 390 in both themes. Expected: 0 violations.
- [ ] **Step 4: Review Focus checks.** Look at a post that opens with a heading (if one exists, find it via `/api/data/blog_posts`) and confirm it has no lede styling.
