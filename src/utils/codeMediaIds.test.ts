import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CODE_MEDIA_IDS } from "./codeMediaIds";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TEXT = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".css", ".html", ".xml"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage"]);
// A media file id (20 hex characters) at the start of a blob path: <id>/<name>.
const MEDIA_ID = /\b[0-9a-f]{20}(?=\/)/g;

function textFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP_DIRS.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return textFiles(path);
    if (!TEXT.has(extname(name)) || /\.test\.[jt]sx?$/.test(name)) return [];
    return [path];
  });
}

describe("CODE_MEDIA_IDS", () => {
  it("lists every media file the code links to, and nothing else", () => {
    const self = join(ROOT, "src/utils/codeMediaIds.ts");
    const files = [
      ...["src", "api", "public"].flatMap((d) => textFiles(join(ROOT, d))),
      join(ROOT, "index.html"),
    ].filter((f) => f !== self);
    const found = new Map<string, string>();
    for (const file of files) {
      for (const id of readFileSync(file, "utf8").match(MEDIA_ID) ?? []) {
        if (!found.has(id)) found.set(id, relative(ROOT, file));
      }
    }
    const listed = new Set(CODE_MEDIA_IDS);
    const missing = [...found].filter(([id]) => !listed.has(id)).map(([id, f]) => `${id} (${f})`);
    const stale = CODE_MEDIA_IDS.filter((id) => !found.has(id));
    const paste = [...found.keys()].sort().map((id) => `  "${id}",`);
    expect({ missing, stale }, `Update src/utils/codeMediaIds.ts to:\n${paste.join("\n")}`).toEqual(
      { missing: [], stale: [] },
    );
  });
});
