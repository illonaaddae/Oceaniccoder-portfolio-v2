import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The phone reading view of a blog post (spec 2026-12-16-blog-phone-reading):
// below 640px the post reads like the Commonwealth news article Illona liked.
// jsdom can't apply media queries, so these pin the approved rules in the CSS.
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (path: string) =>
  readFileSync(join(HERE, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The text inside every `@media (max-width: 640px)` block of a stylesheet. */
function phoneBlocks(css: string): string {
  const out: string[] = [];
  const opener = /@media\s*\(max-width:\s*640px\)\s*{/g;
  for (const m of css.matchAll(opener)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    out.push(css.slice(start, i - 1));
  }
  return out.join("\n");
}

/** The declarations of the first rule whose selector list includes `selector`. */
function rule(block: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\>:]/g, "\\$&");
  const m = block.match(new RegExp(`${esc}\\s*(?:,[^{]*)?{([^}]*)}`));
  return m ? m[1] : "";
}

const blog = phoneBlocks(read("../blog.css"));
const prose = phoneBlocks(read("prose.css"));
const chat = phoneBlocks(read("../chat/chat.css"));

describe("blog post on a phone", () => {
  it("phone head uses Figtree at 30px", () => {
    expect(rule(blog, ".rd.code .bl-article-head h1")).toMatch(
      /font:\s*600 30px\/1\.15 var\(--font-body\)/,
    );
  });

  it("phone head is a full-bleed surface band", () => {
    const head = rule(blog, ".rd.code .bl-article-head");
    expect(head).toMatch(/background:\s*var\(--surface\)/);
    expect(head).toMatch(/margin:[^;]*calc\(-1 \* var\(--gutter\)\)/);
  });

  it("phone prose is 16.5px / 1.6", () => {
    const body = rule(prose, ".rd.code .bl-prose");
    expect(body).toMatch(/font-size:\s*16\.5px/);
    expect(body).toMatch(/line-height:\s*1\.6\b/);
  });

  it("first paragraph or quote becomes a bold lede", () => {
    expect(prose).toContain(".bl-prose > p:first-child");
    expect(prose).toContain(".bl-prose > blockquote:first-child");
    expect(rule(prose, ".rd.code .bl-prose > p:first-child")).toMatch(
      /font:\s*600 18px\/1\.5 var\(--font-body\)/,
    );
  });

  it("phone h2 has no underline rule", () => {
    expect(rule(prose, ".rd.code .bl-prose h2")).toMatch(/border:\s*0/);
  });

  it("links keep their underline", () => {
    expect(`${blog}\n${prose}`).not.toMatch(/text-decoration:\s*none/);
  });

  it("uses tokens only", () => {
    expect(`${blog}\n${prose}\n${chat}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("chat launcher turns round only on article pages, keeping its name for screen readers", () => {
    expect(rule(chat, ".rd:has(.bl-article) .c-chat-launch")).toMatch(/width:\s*52px/);
    const label = rule(chat, ".rd:has(.bl-article) .c-chat-launch .c-chat-launch-label");
    expect(label).toMatch(/clip:\s*rect\(0, 0, 0, 0\)/);
    expect(label).toMatch(/width:\s*1px/);
    expect(chat).not.toMatch(/font-size:\s*0\b/);
  });
});
