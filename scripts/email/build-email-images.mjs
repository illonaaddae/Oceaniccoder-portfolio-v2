/* global Buffer, console */
// Draws the images the email frame uses (api/shared/email/ui.js) into
// public/images/email/. Email apps ignore SVG and CSS filters, so each is a PNG
// drawn at 2x or more. Run after changing a colour, the logo or the stack:
//   node scripts/email/build-email-images.mjs
// Run it on macOS: the code marks are drawn in Menlo / SF Mono, so another
// system's fonts would change their shapes.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// sharp is an Azure Functions dependency, so it lives in api/node_modules.
const sharp = createRequire(path.join(root, "api/package.json"))("sharp");
const out = path.join(root, "public/images/email");

const TEAL = "#0C8599"; // C.teal
const TEAL_LIGHT = "#7dd3e0"; // C.tealLight
// The navbar's dark-theme logo is Oceaniccoder-logo@3x.png under
// `brightness-0 invert sepia saturate-[5] hue-rotate-[175deg]`, which paints
// every opaque pixel one colour. Measured from a browser render of that filter.
const LOGO_DARK = "#eef6ff";
const MONO = "Menlo, 'SF Mono', monospace";

// Each react-icons/si export is GenIcon({...})(props); the JSON holds Simple
// Icons' path data, which is all we need.
const si = readFileSync(path.join(root, "node_modules/react-icons/si/index.js"), "utf8");
function paths(name) {
  const m = si.match(
    new RegExp(
      `module\\.exports\\.${name} = function ${name} \\(props\\) \\{\\s*return GenIcon\\((\\{.*?\\})\\)\\(props\\);`,
      "s",
    ),
  );
  if (!m) throw new Error(`react-icons has no ${name}`);
  const found = [];
  (function walk(node) {
    if (node.tag === "path") found.push(node.attr.d);
    (node.child || []).forEach(walk);
  })(JSON.parse(m[1]));
  return found;
}

// The owner's stack, each in its brand colour. Next.js is white because its
// black mark disappears on the ocean band. Azure isn't in Simple Icons.
const TECH = [
  ["SiReact", "#61DAFB"],
  ["SiTypescript", "#3178C6"],
  ["SiNodedotjs", "#5FA04E"],
  ["SiNestjs", "#E0234E"],
  ["SiNextdotjs", "#FFFFFF"],
  ["SiTailwindcss", "#06B6D4"],
  ["SiPostgresql", "#699EFF"],
  ["SiMongodb", "#47A248"],
  ["SiDocker", "#2496ED"],
  ["SiGit", "#F05032"],
  ["SiFlutter", "#54C5F8"],
  ["SiAppwrite", "#FD366E"],
];

// Code characters, each in a 24x24 box like the icons.
const text = (s, size) =>
  `<text x="12" y="17" font-family="${MONO}" font-size="${size}" font-weight="700" fill="${TEAL_LIGHT}" text-anchor="middle">${s}</text>`;
const prompt = (c) =>
  `<rect x="1" y="3" width="22" height="18" rx="3.5" fill="none" stroke="${c}" stroke-width="1.8"/><text x="11.5" y="15.5" font-family="${MONO}" font-size="9.5" font-weight="700" fill="${c}" text-anchor="middle">&gt;_</text>`;
const CODES = [text("&lt;/&gt;", 15), text("{ }", 16), prompt(TEAL_LIGHT), text("=&gt;", 15)];

const logo = (name, color) =>
  paths(name)
    .map((d) => `<path d="${d}" fill="${color}"/>`)
    .join("");

// Two logos, then one code character.
function cells() {
  const list = [];
  TECH.forEach(([name, color], i) => {
    list.push(logo(name, color));
    if (i % 2 === 1) list.push(CODES[Math.floor(i / 2) % CODES.length]);
  });
  return list;
}

const svg = (w, h, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;

// Four staggered rows, 640x300 (shown at 320x150). The left stays empty so the
// pattern sits beside the logo and reference.
function pattern() {
  const rows = 4;
  const rowH = 300 / rows;
  const step = 92;
  const size = 40;
  const list = cells();
  let body = "";
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const y = rowH * r + rowH / 2;
    for (let x = 236 + (r % 2 ? -46 : 0); x <= 640 - size; x += step) {
      body += `<g transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})">${list[k % list.length]}</g>`;
      k += 1;
    }
  }
  return svg(640, 300, body);
}

async function write(name, image) {
  await image.png({ palette: true }).toFile(path.join(out, name));
}

// The logo in one colour, keeping its alpha.
async function darkLogo() {
  const src = sharp(path.join(root, "public/images/logo/Oceaniccoder-logo@3x.png")).ensureAlpha();
  const { width, height } = await src.metadata();
  const alpha = await src.clone().extractChannel(3).toBuffer();
  return sharp({ create: { width, height, channels: 3, background: LOGO_DARK } }).joinChannel(
    alpha,
  );
}

await write("logo-dark.png", await darkLogo());
await write("header-tech.png", sharp(Buffer.from(pattern())));
await write(
  "footer-prompt.png",
  sharp(Buffer.from(svg(44, 44, `<g transform="translate(2 2) scale(1.667)">${prompt(TEAL)}</g>`))),
);
console.log("wrote logo-dark.png, header-tech.png, footer-prompt.png");
