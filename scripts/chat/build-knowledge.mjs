/**
 * Writes api/chat/knowledge.json: what the chat assistant may say about
 * Illona, built from the same live data the site shows. Runs before each
 * build. A section that can't be fetched keeps the previous file's version,
 * then the in-repo snapshot, so a deploy never fails on a network hiccup.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "api/chat/knowledge.json");
const TIMEOUT_MS = 10_000;

/**
 * GET a collection's documents; null on any failure (never throws). An empty
 * list counts as a failure too, as on the site (`list.length ? list : SNAPSHOT`),
 * so a blip that returns nothing can't wipe a section.
 */
export async function fetchSection(url, fetchImpl = fetch, timeoutMs = TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctl.signal });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body?.documents) && body.documents.length > 0 ? body.documents : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fresh data first, then the previous file's section, then the snapshot. */
export function pickSection(fresh, previous, snapshot) {
  return fresh ?? previous ?? snapshot;
}

/**
 * For each section whose fetch failed: each key from the previous file when
 * it has that key, else the snapshot build. One warning per such section,
 * naming the source each key actually came from.
 * @param {Record<string, unknown>} built the build (snapshot data where a fetch failed)
 * @param {Record<string, unknown> | undefined} previous the last written file
 * @param {[string, string[], unknown][]} sections name, keys, fetched rows (null: failed)
 */
export function fillMissing(built, previous, sections) {
  const out = { ...built };
  const warnings = [];
  for (const [name, keys, fetched] of sections) {
    if (fetched) continue;
    const from = { "the previous file": [], "the repo snapshot": [] };
    for (const k of keys) {
      const prev = previous?.[k];
      out[k] = pickSection(null, prev, built[k]);
      from[prev !== undefined ? "the previous file" : "the repo snapshot"].push(k);
    }
    const parts = Object.entries(from)
      .filter(([, ks]) => ks.length > 0)
      .map(([source, ks]) => `${ks.join(", ")} from ${source}`);
    warnings.push(`chat knowledge: ${name} not fetched; ${parts.join(", ")}`);
  }
  return { out, warnings };
}

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return undefined;
  }
}

async function main() {
  const { createServer } = await import("vite");
  const base = process.env.KNOWLEDGE_SITE ?? "https://oceaniccoder.dev";
  const get = (c, q = "") => fetchSection(`${base}/api/data/${c}${q}`);

  const [rows, certRows, skillRows, journey, education] = await Promise.all([
    get("projects"),
    get("certifications"),
    get("skills", "?limit=200"),
    get("journey"),
    get("education"),
  ]);

  const previous = await readJson(OUT);
  const about = await readJson(path.join(ROOT, "src/redesign/aboutSnapshot.json"));
  const skillSnap = await readJson(path.join(ROOT, "src/redesign/code/home/skillsSnapshot.json"));

  const server = await createServer({
    root: ROOT,
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "error",
  });
  let built;
  try {
    const { buildKnowledge } = await server.ssrLoadModule("/src/redesign/chat/knowledge.ts");
    const { mapCertRows } = await server.ssrLoadModule("/src/redesign/certsLive.ts");
    const { CERTS } = await server.ssrLoadModule("/src/redesign/data.ts");
    built = buildKnowledge({
      liveRows: rows,
      certs: certRows ? mapCertRows(certRows) : CERTS,
      skills: skillRows ?? skillSnap,
      journey: journey ? [...journey].sort(byOrder) : [...about.journey].sort(byOrder),
      education: education ?? about.education,
      now: new Date(),
    });
  } finally {
    await server.close();
  }

  // For each section: the fresh build when its fetch worked, else, key by key,
  // the previous file's version, else the snapshot build already in `built`.
  const sections = [
    ["projects", ["projects", "personalProjects", "caseStudies", "pages"], rows],
    ["certifications", ["certifications"], certRows],
    ["skills", ["skills"], skillRows],
    ["journey", ["career"], journey],
    ["education", ["education"], education],
  ];
  const { out, warnings } = fillMissing(built, previous, sections);
  for (const w of warnings) console.warn(w);

  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(`chat knowledge: wrote ${path.relative(ROOT, OUT)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    // Never fail a deploy over this: keep whatever file is committed.
    console.warn(`chat knowledge: ${err?.message ?? err}; keeping the committed file`);
  });
}
