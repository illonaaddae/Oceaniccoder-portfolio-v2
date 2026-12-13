import { describe, expect, it } from "vitest";
import { readFence } from "./codeFence";

describe("readFence", () => {
  it("drops blank lines before and after the code, keeping its indentation", () => {
    const fence = readFence("language-bash", "\n\n  git checkout <hash>\ngit branch x\n\n\n");
    expect(fence.code).toBe("  git checkout <hash>\ngit branch x");
    expect(fence.language).toBe("bash");
  });

  it("keeps blank lines inside the code", () => {
    expect(readFence(undefined, "a\n\nb\n").code).toBe("a\n\nb");
  });

  it("still drops a pasted Copy code header and takes its language", () => {
    const fence = readFence(undefined, "Copy code\nJavascript\n\nconst a = 1;\n");
    expect(fence).toEqual({ code: "const a = 1;", language: "javascript" });
  });
});
