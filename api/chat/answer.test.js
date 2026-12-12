// @vitest-environment node
import { describe, it, expect } from "vitest";

const { parseAnswer, cleanText, fallbackAnswer, FALLBACK } = await import("./answer.js");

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
    expect(out.reply).toBe("A - B");
  });
});

describe("an empty answer", () => {
  it("gets the Say hello fallback text and the hello source instead of a blank line", () => {
    for (const answer of ["", "   ", "**"]) {
      const out = parseAnswer(JSON.stringify({ answer, sources: ["about"] }), pages);
      expect(out).toEqual({
        reply: "I don't have that. You can ask Illona through Say hello.",
        sources: [pages[2]],
      });
    }
  });

  it("a non-JSON reply that is only markdown markers gets the same fallback", () => {
    for (const raw of ["**", "# ", "- \n* ", "__"]) {
      expect(parseAnswer(raw, pages)).toEqual({ reply: FALLBACK, sources: [pages[2]] });
    }
  });

  it("a truncated reply with no answer text yet gets the same fallback", () => {
    expect(parseAnswer('{"answer":"', pages)).toEqual({ reply: FALLBACK, sources: [pages[2]] });
  });

  it("fallbackAnswer is that reply, and has no source when there is no hello page", () => {
    expect(FALLBACK).toBe("I don't have that. You can ask Illona through Say hello.");
    expect(fallbackAnswer(pages)).toEqual({ reply: FALLBACK, sources: [pages[2]] });
    expect(fallbackAnswer([])).toEqual({ reply: FALLBACK, sources: [] });
  });
});

describe("truncated model output", () => {
  it("returns the answer prefix, cut to the last full sentence, with no sources", () => {
    const raw =
      '{"answer":"She built West Africa Wander. It is for a Ghanaian travel company, with';
    expect(parseAnswer(raw, pages)).toEqual({
      reply: "She built West Africa Wander.",
      sources: [],
    });
  });

  it("unescapes the prefix and keeps it whole when there is no full sentence", () => {
    const raw = '{"answer":"She said \\"hi\\" and then';
    expect(parseAnswer(raw, pages).reply).toBe('She said "hi" and then');
  });
});

describe("cleanText", () => {
  it("writes dash ranges with a plain hyphen", () => {
    expect(cleanText("Nov 2025 \u2013 Present")).toBe("Nov 2025 - Present");
  });

  it("strips markdown and replaces dashes", () => {
    expect(cleanText("**Hi** — there")).toBe("Hi - there");
    expect(cleanText("2019–2021")).toBe("2019 - 2021");
    expect(cleanText("__a__")).toBe("a");
    expect(cleanText("# Title\n- one\n* two")).toBe("Title\none\ntwo");
  });
});
