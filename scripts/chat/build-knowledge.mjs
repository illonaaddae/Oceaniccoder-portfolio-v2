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

  // For each section: the fresh build when its fetch worked, else the previous
  // file's section, else the snapshot build already in `built`.
  const sections = [
    ["projects", ["projects", "personalProjects", "caseStudies", "pages"], rows],
    ["certifications", ["certifications"], certRows],
    ["skills", ["skills"], skillRows],
    ["journey", ["career"], journey],
    ["education", ["education"], education],
  ];
  const out = { ...built };
  for (const [name, keys, fetched] of sections) {
    if (fetched) continue;
    const prevHas = previous && keys.every((k) => previous[k] !== undefined);
    console.warn(
      `chat knowledge: ${name} not fetched, using ${prevHas ? "the previous file" : "the repo snapshot"}`,
    );
    for (const k of keys) out[k] = pickSection(null, previous?.[k], built[k]);
  }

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
