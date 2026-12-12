/* global Buffer, console */
// Draws the topic chips beside each email's eyebrow into public/images/email/
// (used by api/shared/email/ui.js):
//   topic-<name>@3x.png       a Lucide icon on a light chip, for the white body
//   topic-<name>-dark@3x.png  the same on a dark chip, swapped in for dark mode
// Images, because Gmail's dark mode recolours text but never images. Run after
// changing a colour or an icon:
//   node scripts/email/build-email-hero.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// sharp is an Azure Functions dependency, so it lives in api/node_modules.
const sharp = createRequire(path.join(root, "api/package.json"))("sharp");
const out = path.join(root, "public/images/email");

const ACCENT = "#8dd7e7"; // the dark theme's accent
const CHIP = "#0b4a55";

const svg = (w, h, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;

// react-icons keeps each icon as GenIcon({...}) JSON; we draw its elements.
function icon(set, name) {
  const src = readFileSync(path.join(root, `node_modules/react-icons/${set}/index.js`), "utf8");
  const m = src.match(
    new RegExp(
      `module\\.exports\\.${name} = function ${name} \\(props\\) \\{\\s*return GenIcon\\((\\{.*?\\})\\)\\(props\\);`,
      "s",
    ),
  );
  if (!m) throw new Error(`react-icons/${set} has no ${name}`);
  const tree = JSON.parse(m[1]);
  const attrs = (a) =>
    Object.entries(a || {})
      .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${v}"`)
      .join(" ");
  const draw = (node) =>
    (node.child || []).map((c) => `<${c.tag} ${attrs(c.attr)}>${draw(c)}</${c.tag}>`).join("");
  return { root: tree.attr, inner: draw(tree) };
}

// ---------- topic chips ----------

export const TOPICS = {
  receipt: "LuReceipt",
  quote: "LuFileText",
  invoice: "LuWallet",
  plan: "LuShieldCheck",
  booking: "LuCalendarCheck",
  code: "LuKeyRound",
  message: "LuMessageSquare",
  newsletter: "LuNewspaper",
  alert: "LuBell",
  warning: "LuTriangleAlert",
  money: "LuBanknote",
  bills: "LuCalendarClock",
  hello: "LuSparkles",
};

// Light chips sit on the white body; dark ones replace them in dark mode.
const CHIP_STYLES = {
  light: { fill: "#e6f7fa", edge: "#0a6e7d", edgeOpacity: ".18", stroke: "#0a6e7d" },
  dark: { fill: CHIP, edge: ACCENT, edgeOpacity: ".35", stroke: ACCENT },
};
function chip(name, look) {
  const S = 48;
  const st = CHIP_STYLES[look];
  const { inner } = icon("lu", name);
  return svg(
    S,
    S,
    `<rect x=".5" y=".5" width="${S - 1}" height="${S - 1}" rx="14" fill="${st.fill}" stroke="${st.edge}" stroke-opacity="${st.edgeOpacity}"/><g transform="translate(12 12)" fill="none" stroke="${st.stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`,
  );
}

async function write(file, image, density) {
  const info = await sharp(Buffer.from(image), { density })
    .png({ compressionLevel: 9, palette: true, quality: 95, effort: 10 })
    .toFile(path.join(out, file));
  console.log(file, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);
}

// Chips are 48 units drawn at 3x: a light one for the white body and a dark
// one that replaces it in dark mode.
for (const [topic, name] of Object.entries(TOPICS)) {
  await write(`topic-${topic}@3x.png`, chip(name, "light"), 216);
  await write(`topic-${topic}-dark@3x.png`, chip(name, "dark"), 216);
}
