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
- A dark ocean header band: the dark-theme logo on the left, a pattern of technology logos
  and code characters on the right, and a command line under the logo that says what the
  email is.
- A footer line with one code mark and its meaning, like the Sankofa line.
- Light and dark mode, readable with images off, no horizontal scroll at 390px.

## Non-goals

- No change to any email's body, subject, plain-text part or recipients.
- No new email types; no changes to the admin email previews beyond showing the new frame.

## Anti-goals

- Jokes a client wouldn't understand on a payment or invoice email. The command must read as
  a plain description of the email to a non-developer too (`open invoice INV-2026-0042`).
- Anything that hides the document reference. Today the header shows it opposite the logo;
  it moves into the command line and must stay visible text.

## Approaches considered

Header (owner compared all three in light and dark, desktop and phone):

1. **A · Glyphs**: light teal band, normal logo, teal glyph rows. Closest to West Africa
   Wander, but the glyphs fade in dark mode and Gmail can't swap the logo.
2. **B · Terminal** (picked): dark ocean band in both modes, dark-theme logo, glyphs in light
   teal, a command line under the logo. Looks the same in every mail app.
3. **C · Branches**: a commit graph across a white band. Too small to read on phones.

Pattern colours (owner picked B2):

1. **B1 · All teal**: every logo and code character in `#7dd3e0`. Calm, on brand.
2. **B2 · Brand colours** (picked): each logo in its own brand colour, code characters in
   `#7dd3e0`. Logos are recognisable at a glance, even small on phones.

Earlier rounds dropped the rings, dots and `#!` from the pattern; the owner wanted real
technology logos with some code characters kept.

Command line (owner picked 1):

1. **A command per email** (picked): says what the email is and carries its reference.
2. One fixed line on every email.
3. No line.

## Design

**Header band** (replaces the white letterhead): `bgcolor="#04333B"` (the existing `OCEAN`),
rounded top corners as today.

- Left: the dark-theme logo, 140×40, `alt="OceanicCoder"`. It is the navbar's dark-theme
  look (`brightness-0 invert sepia saturate-[5] hue-rotate-[175deg]` on
  `Oceaniccoder-logo@3x.png`) baked into a PNG, because email apps ignore CSS filters.
- Under it, the command: `$ ` then the command text, in the monospace stack, 12–13px,
  `C.tealLight` (`#7dd3e0`) on `#04333B`. Real text, escaped. It wraps on narrow screens
  rather than overflowing.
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
  `gmail-difference` technique so the band and command stay as designed.

**Footer**: before today's site link, email and reason, one line: the `>_` glyph (22px PNG,
`alt=""`) then "**The prompt**: ready for whatever you need next." The owner can change the
wording.

**Images** live in `public/images/email/` (beside the Paid/Due stamps) and are served from
`https://oceaniccoder.dev/images/email/…`: `header-tech.png`, `footer-prompt.png`,
`logo-dark.png`. A committed script in `scripts/email/` regenerates them with `sharp` (the
logo paths read from `react-icons/si`, the dark logo baked from the navbar's filter).

**API**: `shell({ preview, body, reason, meta, command })`.

- `command` given: shown as is.
- Else `meta` given: `open <label in lower case> <number>`.
- Else: a fixed fallback, `hello`.
- The right-hand reference in today's letterhead goes away; the command carries it.

## Command wording (for approval)

References below are the preview samples.

| Email | Command |
|---|---|
| Call confirmed | `$ confirm call --date 2026-10-15` |
| Quote ready | `$ open quote Q-2026-0007` |
| Quote updated | `$ open quote Q-2026-0007 --updated` |
| Quote accepted | `$ accept quote Q-2026-0007` |
| Stage invoice | `$ send invoice Q-2026-0007-INV-2` |
| Stage receipt | `$ issue receipt Q-2026-0007` |
| Maintenance offer | `$ offer care-plan Q-2026-0007` |
| Quote code | `$ unlock quote Q-2026-0007` |
| Invoice code | `$ unlock invoice INV-2026-0042` |
| Receipt code | `$ unlock receipt Q-2026-0007-1-K7Q2X9PL` |
| Invoice | `$ send invoice INV-2026-0042` |
| Invoice paid | `$ issue receipt INV-2026-0042` |
| Payment confirmation | `$ confirm payment INV-2026-0042` |
| Inquiry reviewed | `$ inquiry --status reviewed` |
| Inquiry quoted | `$ inquiry --status quoted` |
| Going ahead | `$ git checkout -b your-project` |
| Inquiry declined | `$ inquiry --status closed` |
| Message reply | `$ reply --to you` |
| Newsletter welcome | `$ subscribe --welcome` |
| New blog post | `$ cat new-post.md` |
| *Admin:* New inquiry | `$ alert inquiry --new` |
| New message | `$ alert message --new` |
| New booking | `$ alert booking 2026-10-15` |
| Booking without a link | `$ alert booking 2026-10-15 --no-link` |
| Quote accepted / declined | `$ alert quote Q-2026-0007 --accepted` / `--declined` |
| Quote payment received / to check | `$ alert payment Q-2026-0007` / `--check` |
| Quote / invoice code locked | `$ alert lock Q-2026-0007` / `INV-2026-0042` |
| Unsigned invoice link blocked | `$ alert link INV-512345 --blocked` |
| Invoice payment received | `$ alert payment INV-2026-0042` |
| Webhook emails (8) | `$ webhook --status failed`, `refused`, `retrying`, `untracked`, `stuck-24h`, `emails-pending`, `receipt-pending`, `bad-setting` |

Booking dates in commands use `YYYY-MM-DD` (the stored `preferredDate`); the body still
shows the friendly date.

## Accessibility

- The `$ ` prompt is `aria-hidden`; the command text is read.
- The logo pattern and footer mark are decorative (`alt=""`).
- `#7dd3e0` on `#04333B` passes AA for small text (about 8.6:1).

## Testing

- `ui.test.js`:
  - the command line renders and is escaped;
  - the fallback order is `command`, then `meta`, then `hello`;
  - the images use absolute `https://oceaniccoder.dev` URLs.
- The catalog test renders all 40 emails and checks each has its command from the table.
- Screenshots of the preview catalog at 390 and 640 in light and dark, and with images off.

## Left to the builder

- Exact font sizes and padding within the ranges above.
- How the command wraps on phones.
- The build script's structure.
