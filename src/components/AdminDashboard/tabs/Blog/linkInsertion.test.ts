import { describe, expect, it } from "vitest";
import { insertLink, EditorSelection } from "./markdownActions";

function selection(value: string, selected: string): EditorSelection {
  const start = value.indexOf(selected);
  return { value, selectionStart: start, selectionEnd: start + selected.length };
}

describe("insertLink", () => {
  it("uses selected text as the label and writes the supplied URL as href", () => {
    const result = insertLink(selection("Read my post", "my post"), "example.com/article");

    expect(result.value).toBe("Read [my post](https://example.com/article)");
    expect(result.value).not.toContain("(url)");
  });

  it("uses a selected URL as both label and href", () => {
    const result = insertLink(
      selection("Visit https://example.com/article today", "https://example.com/article"),
      "https://example.com/article",
    );

    expect(result.value).toBe(
      "Visit [https://example.com/article](https://example.com/article) today",
    );
  });

  it("returns the original selection when the URL is invalid", () => {
    const source = selection("Read my post", "my post");

    expect(insertLink(source, "not a URL")).toEqual(source);
  });
});
