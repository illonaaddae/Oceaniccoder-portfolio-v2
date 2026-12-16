import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The phone reading view of a blog post (spec 2026-12-16-blog-phone-reading):
// below 640px the post reads like the Commonwealth news article Illona liked.
// jsdom can't apply media queries, so these pin the approved rules in the CSS.
// They check exact declarations: an equivalent rewrite (longhands instead of
// the `font` shorthand, say) fails them on purpose, so update both together.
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

interface Rule {
  selectors: string[];
  body: string;
}
/** Every rule in a block, with its selector list split and trimmed. */
const rules = (block: string): Rule[] =>
  [...block.matchAll(/([^{}]+){([^{}]*)}/g)].map((m) => ({
    selectors: m[1].split(",").map((s) => s.replace(/\s+/g, " ").trim()),
    body: m[2],
  }));

/**
 * The declarations for `selector`, from every rule that lists it, in order.
 * Fails the test when no rule lists it, so a renamed selector never passes.
 */
function decls(block: string, selector: string): string {
  const hits = rules(block).filter((r) => r.selectors.includes(selector));
  expect(hits, `no rule for ${selector}`).not.toHaveLength(0);
  return hits.map((r) => r.body).join(";");
}

/** The last value `prop` gets in a declaration list (later wins, as in CSS). */
function value(body: string, prop: string): string | undefined {
  const all = [...body.matchAll(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;]+)`, "g"))];
  return all[all.length - 1]?.[1].trim();
}

const blog = phoneBlocks(read("../blog.css"));
const prose = phoneBlocks(read("prose.css"));
const chat = phoneBlocks(read("../chat/chat.css"));
const LEDE = [".rd.code .bl-prose > p:first-child", ".rd.code .bl-prose > blockquote:first-child"];

describe("blog post on a phone", () => {
  it("finds a phone block in each stylesheet", () => {
    expect(blog).not.toBe("");
    expect(prose).not.toBe("");
    expect(chat).not.toBe("");
  });

  it("phone head uses Figtree at 30px and wraps long words", () => {
    const h1 = decls(blog, ".rd.code .bl-article-head h1");
    expect(value(h1, "font")).toBe("600 30px/1.15 var(--font-body)");
    expect(value(h1, "font-size")).toBeUndefined();
    expect(value(h1, "overflow-wrap")).toBe("anywhere");
  });

  it("phone head is a full-bleed surface band", () => {
    const head = decls(blog, ".rd.code .bl-article-head");
    expect(value(head, "background")).toBe("var(--surface)");
    expect(value(head, "margin")).toBe("4px calc(-1 * var(--gutter)) 20px");
    expect(value(head, "padding")).toBe("22px var(--gutter)");
  });

  it("phone prose is 16.5px / 1.6", () => {
    const body = decls(prose, ".rd.code .bl-prose");
    expect(value(body, "font-size")).toBe("16.5px");
    expect(value(body, "line-height")).toBe("1.6");
  });

  it("only a first paragraph or quote becomes the bold lede", () => {
    const lede = rules(prose).filter((r) => /font:\s*600 18px\/1\.5/.test(r.body));
    expect(lede).toHaveLength(1);
    expect(lede[0].selectors).toEqual(LEDE);
    expect(value(lede[0].body, "font")).toBe("600 18px/1.5 var(--font-body)");
  });

  it("phone headings step down in Figtree: h2 > h3 > h4", () => {
    const size = (sel: string) => {
      const font = value(decls(prose, sel), "font") ?? "";
      expect(font).toMatch(/var\(--font-body\)$/);
      return Number(font.match(/(\d+(?:\.\d+)?)px/)?.[1]);
    };
    expect(value(decls(prose, ".rd.code .bl-prose h2"), "border")).toBe("0");
    const [h2, h3, h4] = ["h2", "h3", "h4"].map((h) => size(`.rd.code .bl-prose ${h}`));
    expect(h2).toBeGreaterThan(h3);
    expect(h3).toBeGreaterThan(h4);
  });

  it("view links keep their gap under a 1em paragraph margin", () => {
    expect(value(decls(prose, ".rd.code .bl-prose p"), "margin-bottom")).toBe("1em");
    expect(value(decls(prose, ".rd.code .bl-prose p.bl-view-line"), "margin-top")).toBe(
      "calc(-1em + 6px)",
    );
    expect(
      value(decls(prose, ".rd.code .bl-prose p.bl-view-line + p.bl-view-line"), "margin-top"),
    ).toBe("calc(-1em + 2px)");
  });

  it("links and code stay visible inside a quote box", () => {
    const box = decls(prose, ".rd.code .bl-prose blockquote:not(:first-child)");
    expect(value(box, "background")).toBe("var(--surface)");
    expect(value(decls(prose, ".rd.code .bl-prose blockquote a"), "text-decoration-color")).toBe(
      "currentColor",
    );
    expect(
      value(
        decls(prose, ".rd.code .bl-prose blockquote:not(:first-child) :not(pre) > code"),
        "background",
      ),
    ).toBe("var(--bg)");
  });

  it("links keep their underline", () => {
    expect(`${blog}\n${prose}`).not.toMatch(/text-decoration(?:-line)?:\s*none/);
  });

  it("uses tokens only", () => {
    expect(`${blog}\n${prose}\n${chat}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });

  it("chat launcher turns round only on article pages, keeping its name for screen readers", () => {
    const launcher = rules(chat).flatMap((r) =>
      r.selectors.filter((s) => s.includes("c-chat-launch")),
    );
    expect(launcher).not.toHaveLength(0);
    for (const s of launcher) expect(s).toMatch(/^\.rd:has\(\.bl-article\) \.c-chat-launch\b/);

    expect(value(decls(chat, ".rd:has(.bl-article) .c-chat-launch"), "width")).toBe("52px");
    const label = decls(chat, ".rd:has(.bl-article) .c-chat-launch .c-chat-launch-label");
    expect(value(label, "clip")).toBe("rect(0, 0, 0, 0)");
    expect(value(label, "width")).toBe("1px");
    expect(chat).not.toMatch(/font-size:\s*0(?![.\d])/);
  });
});
