# Design: terminal email frame

Status: approved by the owner, 2026-12-04. Ticket: OC-0.

## Intent

The owner likes the West Africa Wander emails (a tinted header band with the logo and a
pattern of Adinkra symbols, and a footer line naming one symbol and its meaning) and wants
OceanicCoder's emails to get the same treatment, made techie: the owner is a developer.
Every email should look professional and feel like it came from an engineer.

## Goals

- One new frame for all 40 emails (21 to clients, 19 admin alerts), changed in one place:
  `shell()` in `api/shared/email/ui.js`. Templates keep their bodies.
- A dark ocean header band: the dark-theme logo on the left, the document reference under
  it when the email has one, and a pattern of technology logos and code characters on the
  right.
- A footer line with one code mark and its meaning, like the Sankofa line.
- Light and dark mode, readable with images off, no horizontal scroll at 390px.

## Non-goals

- No change to any email's body, subject, plain-text part or recipients.
- No new email types; no changes to the admin email previews beyond showing the new frame.

## Anti-goals

- Repeating what the heading already says. Every email opens with an eyebrow and a heading
  that name it; the header doesn't restate them.
- Anything that hides the document reference. Today the header shows it opposite the logo;
  it moves under the logo and must stay visible text.

## Approaches considered

Header (owner compared all three in light and dark, desktop and phone):

1. **A · Glyphs**: light teal band, normal logo, teal glyph rows. Closest to West Africa
   Wander, but the glyphs fade in dark mode and Gmail can't swap the logo.
2. **B · Terminal** (picked): dark ocean band in both modes, dark-theme logo, glyphs in light
   teal. Looks the same in every mail app.
3. **C · Branches**: a commit graph across a white band. Too small to read on phones.

Pattern colours (owner picked B2):

1. **B1 · All teal**: every logo and code character in `#7dd3e0`. Calm, on brand.
2. **B2 · Brand colours** (picked): each logo in its own brand colour, code characters in
   `#7dd3e0`. Logos are recognisable at a glance, even small on phones.

Earlier rounds dropped the rings, dots and `#!` from the pattern; the owner wanted real
technology logos with some code characters kept.

Command line: the owner first picked a command per email (`$ open quote Q-2026-0007`), then
dropped it after seeing the sample: it repeated the heading under it. The reference it carried
stays, as a plain label under the logo.

## Design

**Header band** (replaces the white letterhead): `bgcolor="#04333B"` (the existing `OCEAN`),
rounded top corners as today.

- Left: the dark-theme logo, 140×40, `alt="OceanicCoder"`. It is the navbar's dark-theme
  look (`brightness-0 invert sepia saturate-[5] hue-rotate-[175deg]` on
  `Oceaniccoder-logo@3x.png`) baked into a PNG, because email apps ignore CSS filters.
- Under it, only when `meta` has a number: the reference, `<label> · <number>`, e.g.
  `QUOTE · Q-2026-0007`. The label in the existing small-caps `LABEL` style, the number in
  the body font at 13–15px, bold, tabular figures; both `C.tealLight` (`#7dd3e0`) on
  `#04333B`. Real text, escaped. It wraps on narrow screens rather than overflowing. No
  `meta`: the logo alone.
- Right: the pattern PNG, 640×300 drawn, shown at 320×150, shrinking on phones, `alt=""`
  (decorative). Four staggered rows; the left of the image stays empty so it sits beside
  the logo. Cells repeat two logos, then one code character:
  - Logos, in brand colours: React `#61DAFB`, TypeScript `#3178C6`, Node.js `#5FA04E`,
    NestJS `#E0234E`, Next.js `#FFFFFF` (its black mark disappears on the band), Tailwind
    `#06B6D4`, PostgreSQL `#699EFF`, MongoDB `#47A248`, Docker `#2496ED`, Git `#F05032`,
    Flutter `#54C5F8`, Appwrite `#FD366E`.
  - Code characters, in `#7dd3e0`: `</>`, `{ }`, `>_` (boxed), `=>`. No rings, dots or `#!`.
  - Logo shapes come from Simple Icons (via `react-icons/si`, already a dependency). Azure
    isn't in Simple Icons, so it's left out. The owner can change the list.
- Dark mode: the existing `[bgcolor="#04333B"]` rule already lifts the band to `#0b4f5c`.
  Gmail's colour inversion is countered with the existing `gmail-screen` /
  `gmail-difference` technique so the band and reference stay as designed.

**Footer**: before today's site link, email and reason, one line: the `>_` glyph (22px PNG,
`alt=""`) then "**The prompt**: ready for whatever you need next." The owner can change the
wording.

**Images** live in `public/images/email/` (beside the Paid/Due stamps) and are served from
`https://oceaniccoder.dev/images/email/…`: `header-tech.png`, `footer-prompt.png`,
`logo-dark.png`. A committed script in `scripts/email/` regenerates them with `sharp` (the
logo paths read from `react-icons/si`, the dark logo baked from the navbar's filter).

**API**: `shell({ preview, body, reason, meta })` is unchanged. No call site changes; all 40
emails get the new frame through `shell()`.

**Preview sample**: the admin catalog's booking sample uses `preferredDate: "Thursday, 15
October 2026"`, but production passes the stored `YYYY-MM-DD` (`api/create-booking`). The
sample changes to `"2026-10-15"` so the preview, and its header reference, match what clients
get.

## Accessibility

- The reference is read as text; the `·` between label and number is `aria-hidden`.
- The logo pattern and footer mark are decorative (`alt=""`).
- `#7dd3e0` on `#04333B` passes AA for small text (about 8.6:1); on the dark-mode band
  `#0b4f5c` it must still pass 4.5:1 (check it, lighten the text in the dark rules if not).

## Testing

- `ui.test.js`:
  - the header has `bgcolor="#04333B"`, the dark logo, the pattern (`alt=""`) and no white
    letterhead;
  - with `meta` the label and number render, escaped; without `meta` no reference row;
  - the footer has the prompt mark and line;
  - every image uses an absolute `https://oceaniccoder.dev/images/email/` URL.
- The catalog test renders all 40 emails and checks each has the new header, and that every
  email with `meta` shows its number in the header.
- Screenshots of the preview catalog at 390 and 640 in light and dark, and with images off.

## Left to the builder

- Exact font sizes and padding within the ranges above.
- How the reference wraps on phones.
- The build script's structure.
