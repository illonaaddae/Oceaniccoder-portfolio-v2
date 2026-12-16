# Blog post: phone reading view

Approved by Illona on 2026-12-16 after she saw a mock-up on the live post.

## Why

Illona finds the Commonwealth Secretariat's news article easy to read on a phone and wants her posts to feel like it. On a 390px phone today, the 38px Geist title takes about four lines and the first sentence starts about 800px down. The "Ask about Illona" pill also covers the text.

## Goals

- Phone only (`max-width: 640px`): the title, cover and opening line all show on the first screen.
- Headings in Figtree, the closest free match to the Effra font they use (Effra is a paid Dalton Maag font).
- The text is denser but still readable.
- Light and dark themes both work, and the page meets WCAG 2.2 AA.

## Non-goals

- The tablet and desktop article layout stays as it is.
- The blog index and other pages are left alone.
- No new fonts and no new colour tokens.

## Anti-goals

- Copying their look (navy, pills, share icons). We take their structure, not their brand.
- Links with no underline: the reader must not have to rely on colour alone.

## Approaches

1. **CSS-only phone overrides in the existing blog styles (picked).** `blog.css` gets the head and cover rules, `prose.css` the body rules, and a page-scoped rule shrinks the chat pill to its icon. This is the smallest change, desktop can't be affected, and the dashboard preview reads like the phone post because `prose.css` is shared.
2. **A separate phone article component.** It would duplicate markup and drift from desktop, so I didn't pick it.
3. **Change the type scale for all sizes.** That goes against "phone view" and would undo the approved desktop design.

## Design (what was mocked and approved)

- Article top padding goes down to 8px. The back link stays at the 44px tap height.
- The head block (`.bl-article-head`) is a full-bleed `var(--surface)` band with padding of 22px plus the 20px page gutter.
  - Kicker: 14px.
  - h1: Figtree 600, 30px/1.15, -0.02em letter spacing, no 22ch cap.
  - Byline: 14px, 14px above it.
- The cover has 20px below it.
- Prose:
  - Body: 16.5px/1.6, with 1em between paragraphs.
  - First child (a quote or paragraph) becomes a bold lede: Figtree 600, 18px/1.5, `var(--text)`, no bar.
  - h2: Figtree 600, 24px/1.25, no underline rule.
  - h3: Figtree 600, 19px.
  - List items: 0.3em apart.
  - Quotes after the first: `var(--surface)` box, 16px by 18px padding, 12px radius, `var(--text)`.
- Chat launcher on article pages: a 52px round button showing only `>_`. Its accessible name stays "Ask about Illona" through visually hidden text, not `font-size: 0`.

## Left to the builder

- How to scope the launcher change to article pages. A body or page class is fine, or `:has(.bl-article)`.
- The dashboard post preview shares `prose.css`, so check it still reads well at phone width.
