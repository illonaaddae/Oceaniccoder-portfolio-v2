import { describe, expect, it } from "vitest";
import { aboutTextFrom, defaultAboutText, toParagraphs } from "./aboutText";

describe("aboutText", () => {
  it("keeps the page's words where the row has none", () => {
    expect(aboutTextFrom(undefined, 20)).toEqual(defaultAboutText(20));
    expect(aboutTextFrom({ aboutBio: "   " }, 20).bio).toMatch(/more than 20 students\.$/);
  });

  it("uses the row's words, never the old site's title or story", () => {
    const t = aboutTextFrom(
      {
        story: "Old site story",
        title: "Old title",
        aboutSummary: " New line. ",
        aboutSignOff: "Illona",
      },
      30,
    );
    expect(t.summary).toBe("New line.");
    expect(t.signOff).toBe("Illona");
    expect(t.story).toEqual(defaultAboutText(30).story);
    expect(t.bio).toMatch(/more than 30 students\./);
  });

  it("splits a story into paragraphs on blank lines", () => {
    expect(toParagraphs("One\nline.\n\n\nTwo.\n  \nThree.")).toEqual([
      "One line.",
      "Two.",
      "Three.",
    ]);
  });
});
