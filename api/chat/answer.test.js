// @vitest-environment node
import { describe, it, expect } from "vitest";

const { parseAnswer, cleanText } = await import("./answer.js");

const pages = [
  { id: "projects", kind: "page", label: "Projects", path: "projects" },
  { id: "about", kind: "page", label: "About", path: "about" },
  { id: "hello", kind: "page", label: "Say hello", path: "hello" },
  { id: "book", kind: "page", label: "Book a call", path: "book" },
];

describe("parseAnswer", () => {
  it("keeps known ids, drops unknown and duplicates, caps at 3", () => {
    const raw = JSON.stringify({
      answer: "She builds web apps.",
      sources: ["about", "nope", "about", "projects", "hello", "book"],
    });
    const out = parseAnswer(raw, pages);
    expect(out.reply).toBe("She builds web apps.");
    expect(out.sources.map((s) => s.id)).toEqual(["about", "projects", "hello"]);
    expect(out.sources[0]).toEqual(pages[1]);
  });

  it("falls back to cleaned raw text with no sources when not JSON", () => {
    const out = parseAnswer("**Hi** there", pages);
    expect(out).toEqual({ reply: "Hi there", sources: [] });
  });

  it("cleans the answer text of a valid JSON reply", () => {
    const out = parseAnswer(JSON.stringify({ answer: "A — B", sources: [] }), pages);
    expect(out.reply).toBe("A, B");
  });
});

describe("cleanText", () => {
  it("strips markdown and replaces dashes", () => {
    expect(cleanText("**Hi** — there")).toBe("Hi, there");
    expect(cleanText("2019–2021")).toBe("2019, 2021");
    expect(cleanText("__a__")).toBe("a");
    expect(cleanText("# Title\n- one\n* two")).toBe("Title\none\ntwo");
  });
});
