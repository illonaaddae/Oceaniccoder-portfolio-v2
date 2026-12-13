// Email kit: table-based HTML with inline styles, which is what email clients
// render reliably. Plain functions, because api/ has no JSX build step. Every
// value passes through esc() and every link through safeUrl(); templates only
// compose these blocks.
//
// The look follows the client pages (quote, receipt, pay): white paper, the
// wave mark and her name at the top, a mono reference line, a large heading,
// and money shown on a receipt slip with dashed rules and a Paid or Due stamp.

// The site's light tokens (src/redesign/redesign.css). The keys are older than
// the redesign; senders use C.ink, C.ink2, C.ink3, C.line and C.tealDark.
const C = {
  ink: "#04333b", // --text
  ink2: "#4b5f63", // --text-2
  ink3: "#5c7074", // quieter meta text, still 5.2:1 on white
  line: "#dde4e6", // --line
  control: "#7a9094", // --control-line: a secondary button's border
  teal: "#0c8599", // --accent-deco
  tealDark: "#0a6e7d", // --accent: links
  tealLight: "#8dd7e7", // the dark theme's accent
  button: "#04333b", // --btn
  bg: "#ffffff",
  surface: "#f5f7f8", // --surface: code and notice boxes
  ok: "#15803d",
  okBg: "#f0fdf4",
  warn: "#b45309",
  warnBg: "#fffbeb",
  info: "#0a6e7d",
  infoBg: "#e6f7fa",
  danger: "#b91c1c",
  dangerBg: "#fef2f2",
};

// The site's faces. Apple Mail, iOS Mail and Outlook for Mac load them; Gmail
// and Outlook for Windows ignore web fonts and use the system fallbacks.
const BODY =
  "Figtree,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY =
  "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
// Email titles, and the label beside each title's icon, keep the old
// emails' face, which she preferred for headings.
const HEADING =
  "'Ysabeau Office',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&family=Geist:wght@600&family=Geist+Mono:wght@500;600&family=Ysabeau+Office:wght@700&display=swap" rel="stylesheet">';

const SITE = "https://oceaniccoder.dev";
const CONTACT = "hello@oceaniccoder.dev";
// Drawn at 3x from the site's own CSS (the header mark and .pay-stamp), so
// they match the pages. Images, because Gmail recolours text but never images.
// The stamps sit on the brand colour, so only their light-on-dark version is
// used. stamp-paid@3x.png and stamp-due@3x.png belong to the old kit and stay
// for emails already sent.
const IMG = `${SITE}/images/email`;
const MARK = `${IMG}/mark@3x.png`;
const STAMPS = {
  paid: { dark: `${IMG}/stamp-paid-dark@3x.png`, w: 81, h: 45 },
  due: { dark: `${IMG}/stamp-due-dark@3x.png`, w: 71, h: 43 },
};
const TONES = {
  ok: [C.ok, C.okBg],
  warn: [C.warn, C.warnBg],
  info: [C.info, C.infoBg],
  danger: [C.danger, C.dangerBg],
};

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(u) {
  try {
    const url = new URL(String(u));
    if (url.protocol === "https:") return url.toString();
    if (url.protocol === "http:" && url.hostname === "localhost") return url.toString();
  } catch {
    /* fall through */
  }
  return "#";
}

function multiline(text) {
  return esc(text).replace(/\n/g, "<br>");
}

// Dark mode for the clients that honour it (Apple Mail, iOS Mail, Outlook for
// Mac), with the site's dark tokens. Colours live inline, so the rules match
// the palette values in those inline styles; senders need no classes. Gmail
// ignores these rules and darkens the light version its own way; the brand
// band and card heads are protected from that below.
const DARK = {
  bg: "#001321",
  surface: "#031d2e",
  line: "#143a4c",
  ink: "#f2fafd",
  ink2: "#a3bcc2",
  accent: "#8dd7e7",
};
// The hero and the money cards sit on the brand colour, which must stay dark
// everywhere. Gmail's apps ignore prefers-color-scheme and invert colours
// themselves, turning a dark band pale and its white text dark. A same-colour
// gradient keeps the background (Gmail leaves background images alone), and
// two blend layers turn the inverted text back to white. Gmail swaps the
// doctype for a <u>, so "u + .body" matches nowhere else, and in light mode
// both blends are no-ops over black.
// hteumeuleu.com/2021/fixing-gmail-dark-mode-css-blend-modes
const BRAND = "#04333b";
const ON_BRAND = "#c7dde2"; // body text on the brand colour (9.6:1)
const ON_BRAND_2 = "#a3bcc2"; // quieter text on it (7.2:1)
// Text stamps on the brand colour, light enough to read on it.
const LOUD = { ok: "#86efac", warn: "#fcd34d", danger: "#fca5a5" };
const GMAIL_CSS = `u + .body .gmail-screen{background:#000;mix-blend-mode:screen}
u + .body .gmail-difference{background:#000;mix-blend-mode:difference}`;
const keepDark = (color) =>
  `background:${color};background-image:linear-gradient(${color},${color})`;
// Content on the brand colour, wrapped so Gmail's inversion leaves it light.
function onDark(html, inline = false) {
  const tag = inline ? "span" : "div";
  return `<${tag} class="gmail-screen"><${tag} class="gmail-difference">${html}</${tag}></${tag}>`;
}

const DARK_CSS = `<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
${GMAIL_CSS}
.oc-dark{display:none;mso-hide:all}
@media (max-width:480px){.oc-hero{padding:48px 20px!important}.oc-body{padding:28px 20px 16px!important}.oc-foot{padding:20px 20px 28px!important}.oc-h1{font-size:24px!important}}
@media (prefers-color-scheme:dark){
body{background:${DARK.bg}!important}
[style*="background:${C.bg}"]{background:${DARK.bg}!important}
[style*="background:${C.surface}"]{background:${DARK.surface}!important}
[style*="background:#f5f7f8"]{background:${DARK.surface}!important}
[style*="${C.line}"]{border-color:${DARK.line}!important}
[style*="color:${C.ink}"]{color:${DARK.ink}!important}
[style*="color:${C.ink2}"],[style*="color:${C.ink3}"]{color:${DARK.ink2}!important}
[style*="color:${C.tealDark}"]{color:${DARK.accent}!important}
[style*="border:1px solid ${C.control}"]{border-color:#4f7383!important}
[style*="background:${C.button}"]{background:${DARK.ink}!important;color:${DARK.bg}!important}
[style*="color:${C.ok}"]{color:#4ade80!important}
[style*="color:${C.warn}"]{color:#fbbf24!important}
[style*="color:${C.danger}"]{color:#f87171!important}
[style*="background:${C.okBg}"]{background:#0c2a1a!important}
[style*="background:${C.warnBg}"]{background:#2d2008!important}
[style*="background:${C.infoBg}"]{background:#04333b!important}
[style*="background:${C.dangerBg}"]{background:#2e0f12!important}
[bgcolor="${BRAND}"]{background:#063f49!important;background-image:none!important}
.oc-light{display:none!important}
.oc-dark{display:inline-block!important}
}</style>`;

// The band: the wave mark and the brand name, as on the site's header,
// with the document reference (meta = { label: "Quote", number:
// "Q-2026-0007" }) on the right in mono.
function letterhead(meta) {
  const ref =
    meta?.label && meta?.number
      ? `<td align="right" style="vertical-align:middle;padding-left:12px;text-align:right">${onDark(`<div style="font-family:${MONO};font-size:13px;line-height:1.4;color:${ON_BRAND_2}">${esc(meta.label)}</div><div style="font-family:${MONO};font-size:13px;line-height:1.4;font-weight:600;color:${C.tealLight};overflow-wrap:anywhere">${esc(meta.number)}</div>`)}</td>`
      : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;padding-right:12px"><img src="${MARK}" width="40" height="40" alt="" style="display:block;border:0;width:40px;height:40px"></td>
<td style="vertical-align:middle;white-space:nowrap">${onDark(`<span style="font-family:${DISPLAY};font-size:22px;font-weight:600;letter-spacing:-.02em;color:#ffffff">OceanicCoder</span>`)}</td>
</tr></table></td>${ref}
</tr></table>`;
}

// The topic chip above the heading (scripts/email/build-email-hero.mjs draws
// them). Templates may name one; otherwise it follows the tone and the words.
const TOPICS = [
  "receipt",
  "quote",
  "invoice",
  "plan",
  "booking",
  "code",
  "message",
  "newsletter",
  "alert",
  "warning",
  "money",
  "bills",
  "hello",
];
function guessTopic({ topic, tone, eyebrow, title }) {
  if (TOPICS.includes(topic)) return topic;
  if (tone === "warn" || tone === "danger") return "warning";
  const words = `${eyebrow || ""} ${title || ""}`.toLowerCase();
  const rules = [
    [/receipt|payment received|paid/, "receipt"],
    [/\bcode\b|locked/, "code"],
    [/invoice|pay your|reminder|charge/, "invoice"],
    [/quote|proposal|accepted|declined/, "quote"],
    [/plan|maintenance|support/, "plan"],
    [/booking|call|meet/, "booking"],
    [/newsletter|post|subscri/, "newsletter"],
    [/bill/, "bills"],
    [/payment|paystack/, "money"],
    [/message|reply|contact|inquiry|project/, "message"],
  ];
  return (rules.find(([re]) => re.test(words)) || [null, "alert"])[1];
}

const FOOT = "#f5f7f8"; // --surface

// The email has no frame: the brand band runs edge to edge across the top
// with the letterhead, the body sits on white below it, and the footer runs
// edge to edge on --surface. Each row centres a 600px column, so the band,
// the words and the footer line up on wide screens and fill a phone.
function shell({ preview, body, reason, meta }) {
  const column = (cls, style, html) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto"><tr><td class="${cls}" style="${style}">${html}</td></tr></table>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">${FONT_LINK}${DARK_CSS}<title>OceanicCoder</title></head>
<body class="body" style="margin:0;padding:0;background:${C.bg};font-family:${BODY};color:${C.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td bgcolor="${BRAND}" style="${keepDark(BRAND)};padding:0">
${column("oc-hero", "padding:50px 36px", letterhead(meta))}
</td></tr>
<tr><td style="background:${C.bg};padding:0">
${column("oc-body", `padding:36px 36px 24px;font-family:${BODY};font-size:16px;line-height:1.6;color:${C.ink2};overflow-wrap:anywhere`, body)}
</td></tr>
<tr><td style="background:${FOOT};padding:0">
${column("oc-foot", `padding:24px 36px 32px;font-family:${BODY};font-size:13px;line-height:1.6;color:${C.ink3}`, `<a href="${SITE}" style="color:${C.tealDark};text-decoration:none;font-weight:500">oceaniccoder.dev</a> &middot; <a href="mailto:${CONTACT}" style="color:${C.tealDark};text-decoration:none;font-weight:500">${CONTACT}</a><br>${esc(reason)}`)}
</td></tr></table></body></html>`;
}

// The heading, on white under the band, as in the first kit: a topic chip
// beside the eyebrow in mono capitals, the heading, then the intro. The band itself
// only carries the letterhead, so it stays short. Warnings colour the
// eyebrow so status reads at a glance.
function heading({ eyebrow, title, intro, tone = "info", topic }) {
  const chip = guessTopic({ topic, tone, eyebrow, title });
  const loud = tone === "warn" || tone === "danger";
  const eyebrowColour = loud ? TONES[tone][0] : C.tealDark;
  const chipImg = (src, cls, display) =>
    `<img class="${cls}" src="${src}" width="28" height="28" alt="" style="display:${display};border:0;width:28px;height:28px">`;
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px"><tr>
<td style="vertical-align:middle;padding-right:10px">${chipImg(`${IMG}/topic-${chip}@3x.png`, "oc-light", "block")}${chipImg(`${IMG}/topic-${chip}-dark@3x.png`, "oc-dark", "none")}</td>
${eyebrow ? `<td style="vertical-align:middle;font-family:${HEADING};font-size:14px;line-height:1.4;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${eyebrowColour}">${esc(eyebrow)}</td>` : ""}
</tr></table>` +
    `<h1 class="oc-h1" style="font-family:${HEADING};font-size:28px;line-height:1.15;color:${C.ink};margin:0 0 ${intro ? 12 : 24}px;font-weight:700;letter-spacing:-.025em">${esc(title)}</h1>` +
    (intro
      ? `<p style="margin:0 0 24px;font-size:17px;line-height:1.55;color:${C.ink2}">${multiline(intro)}</p>`
      : "")
  );
}

function p(text) {
  return `<p style="margin:0 0 16px">${multiline(text)}</p>`;
}

// References and invoice numbers (Q-2026-0007-INV-1) read in mono, as on the pages.
const looksLikeCode = (v) => /^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(String(v));
const DASHED = `border-top:1px dashed ${C.line}`;

// Every titled card has the same head on the brand colour, like a bank
// statement: the title, and for money a figure in white and a Paid or Due
// stamp. The rows sit below on white with the receipt's dashed lines. The
// top band stays the tallest header; these heads are kept compact. A card
// with no title, figure or status is a plain white box. body is trusted
// template HTML shown under the rows; callers escape anything in it that
// came from a user.
function card({ title, highlight, highlightLabel, status, rows = [], body = "" }) {
  const branded = Boolean(title || highlight || status);
  const long = String(highlight ?? "").length > 18;
  // On the brand colour the stamp is always the light one.
  const stampOnBrand = () => {
    if (!status) return "";
    const img = STAMPS[String(status.label).toLowerCase()];
    // Three quarters size, so the stamp doesn't make the head taller than the band.
    if (img) {
      const w = Math.round(img.w * 0.75);
      const h = Math.round(img.h * 0.75);
      return `<img src="${img.dark}" width="${w}" height="${h}" alt="${esc(status.label)}" style="display:inline-block;border:0;width:${w}px;height:${h}px;vertical-align:middle">`;
    }
    const colour = LOUD[status.tone] || C.tealLight;
    return onDark(
      `<span style="display:inline-block;font-family:${MONO};font-size:13px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:${colour};border:2px solid ${colour};border-radius:8px;padding:5px 10px;white-space:nowrap">${esc(status.label)}</span>`,
      true,
    );
  };
  const figure = highlight
    ? onDark(
        `${highlightLabel ? `<div style="font-size:15px;color:${ON_BRAND};margin:${title || status ? 6 : 0}px 0 0">${esc(highlightLabel)}</div>` : ""}<div style="font-family:${DISPLAY};font-size:${long ? 24 : 32}px;line-height:1.12;font-weight:600;letter-spacing:-.03em;color:#ffffff;font-variant-numeric:tabular-nums;margin-top:${highlightLabel ? 0 : 6}px">${long ? esc(highlight) : `<span style="white-space:nowrap">${esc(highlight)}</span>`}</div>`,
      )
    : "";
  const head = branded
    ? `<tr><td bgcolor="${BRAND}" style="${keepDark(BRAND)};border-radius:14px 14px 0 0;padding:${highlight ? "14px 24px 16px" : "14px 24px"}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:top">${title ? onDark(`<span style="font-family:${MONO};font-size:13px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:${ON_BRAND_2}">${esc(title)}</span>`) : ""}</td>
${status ? `<td align="right" style="vertical-align:top;padding-left:12px;white-space:nowrap;text-align:right">${stampOnBrand()}</td>` : ""}
</tr></table>
${figure}
</td></tr>`
    : "";
  const shown = rows.filter(([, value]) => value !== undefined && value !== null && value !== "");
  const rowHtml = shown.length
    ? `<tr><td style="padding:4px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${shown
        .map(
          ([label, value], i) =>
            `<tr><td style="padding:12px 0;${i ? `${DASHED};` : ""}color:${C.ink2};font-size:15px;vertical-align:top;white-space:nowrap">${esc(label)}</td><td align="right" style="padding:12px 0 12px 16px;${i ? `${DASHED};` : ""}color:${C.ink};font-size:15px;font-weight:500;text-align:right;font-variant-numeric:tabular-nums;${looksLikeCode(value) ? `font-family:${MONO};font-size:14px;` : ""}">${esc(value)}</td></tr>`,
        )
        .join("")}</table></td></tr>`
    : "";
  const extra = body
    ? `<tr><td style="${rowHtml ? `${DASHED};padding:16px 24px 6px` : "padding:18px 24px 12px"};font-size:15px">${body}</td></tr>`
    : "";
  const inner = rowHtml + extra;
  const top = inner ? head : head.replace("border-radius:14px 14px 0 0", "border-radius:14px");
  const box = inner
    ? `<tr><td style="border:1px solid ${C.line};${branded ? "border-top:0;border-radius:0 0 14px 14px" : "border-radius:14px"};background:${C.bg}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${inner}</table></td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin:0 0 28px">${top}${box}</table>`;
}

// A one-time code on its own, large and in mono. Digits stay one text run
// (spacing is CSS only), and user-select:all makes one tap or click select
// the whole code in clients that honour it (Apple Mail, iOS Mail and others).
function codeBlock({ label, code }) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px">
<tr><td align="center" style="background:${C.surface};border-radius:14px;padding:22px 20px">
${label ? `<div style="font-size:15px;color:${C.ink2};margin:0 0 8px">${esc(label)}</div>` : ""}<div style="font-family:${MONO};font-size:36px;line-height:1.2;font-weight:600;color:${C.ink};letter-spacing:.22em;padding-left:.22em;-webkit-user-select:all;user-select:all">${esc(code)}</div>
</td></tr></table>`;
}

// Pills, like the site's buttons: dark for the main action, outlined for the rest.
function button({ href, label, variant = "primary" }) {
  const base = `display:inline-block;border-radius:999px;font-family:${BODY};font-size:16px;line-height:1.2;font-weight:600;text-decoration:none;margin:0 8px 10px 0;padding:14px 26px`;
  if (variant === "secondary") {
    return `<a href="${esc(safeUrl(href))}" style="${base};background:${C.bg};color:${C.ink};border:1px solid ${C.control};padding:13px 25px">${esc(label)}</a>`;
  }
  return `<a href="${esc(safeUrl(href))}" style="${base};background:${C.button};color:#ffffff">${esc(label)}</a>`;
}

function buttons(...html) {
  return `<div style="margin:4px 0 22px">${html.join("")}</div>`;
}

// Numbered steps, with outlined numbers like the quote page's progress.
function steps(items) {
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px">` +
    items
      .map(
        (text, i) =>
          `<tr><td style="vertical-align:top;padding:0 14px 12px 0"><div style="width:26px;height:26px;border:1px solid ${C.control};border-radius:13px;font-family:${MONO};font-size:13px;font-weight:600;line-height:26px;text-align:center;color:${C.ink}">${i + 1}</div></td><td style="vertical-align:top;padding:3px 0 12px;font-size:15px;color:${C.ink2}">${esc(text)}</td></tr>`,
      )
      .join("") +
    `</table>`
  );
}

function notice({ tone = "info", text }) {
  const [color, bg] = TONES[tone] || TONES.info;
  return `<div style="background:${bg};border-radius:12px;padding:14px 18px;margin:0 0 22px;font-size:15px;line-height:1.5;font-weight:500;color:${color}">${multiline(text)}</div>`;
}

function divider() {
  return `<div style="border-top:1px solid ${C.line};margin:28px 0"></div>`;
}

function small(text, link) {
  const a = link
    ? ` <a href="${esc(safeUrl(link.href))}" style="color:${C.tealDark};font-weight:600">${esc(link.label)}</a>`
    : "";
  return `<p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:${C.ink3}">${multiline(text)}${a}</p>`;
}

// "GHS 5,100.00": the code, not a symbol, so it reads the same in every font.
function money(amount, currency) {
  const n = Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${n}` : n;
}

function lines(...parts) {
  return parts.filter((x) => x !== undefined && x !== null && x !== "").join("\n");
}

module.exports = {
  C,
  esc,
  safeUrl,
  multiline,
  shell,
  heading,
  p,
  card,
  codeBlock,
  button,
  buttons,
  steps,
  notice,
  divider,
  small,
  money,
  lines,
};
