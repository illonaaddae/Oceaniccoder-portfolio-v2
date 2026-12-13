import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArticleBody } from "../CodeBlogPost";
import { readFence } from "./codeFence";

const JS = 'const answer = 42;\nconsole.log("hi", answer); // say it';
const fence = (lang: string, code: string) => "```" + lang + "\n" + code + "\n```";

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(writeText) },
  });
  return navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
}

afterEach(() => {
  // jsdom has no clipboard; put it back that way.
  Reflect.deleteProperty(navigator, "clipboard");
  vi.useRealTimers();
});

describe("fenced code in a post", () => {
  it("colours the code with Prism token spans and shows the language", () => {
    const { container } = render(<ArticleBody content={fence("javascript", JS)} />);
    const code = container.querySelector("pre.bl-code code");
    expect(code).not.toBeNull();
    expect(code?.querySelector(".token.keyword")?.textContent).toBe("const");
    expect(code?.querySelector(".token.number")?.textContent).toBe("42");
    expect(code?.querySelector(".token.string")?.textContent).toBe('"hi"');
    expect(code?.querySelector(".token.comment")?.textContent).toBe("// say it");
    expect(code?.textContent).toBe(JS);
    // Colours come from blog.css classes, never inline styles.
    expect(container.querySelector("pre.bl-code [style*='color']")).toBeNull();
    expect(container.querySelector(".bl-codelang")?.textContent).toBe("javascript");
  });

  it("knows fence aliases like js and sh", () => {
    const { container } = render(
      <ArticleBody content={`${fence("js", "let a = 1;")}\n\n${fence("sh", "echo $HOME")}`} />,
    );
    const blocks = container.querySelectorAll("pre.bl-code");
    expect(blocks[0].querySelector(".token.keyword")?.textContent).toBe("let");
    expect(blocks[1].querySelector(".token")).not.toBeNull();
    expect([...container.querySelectorAll(".bl-codelang")].map((n) => n.textContent)).toEqual([
      "js",
      "sh",
    ]);
  });

  it("leaves inline code inline and uncoloured", () => {
    const { container } = render(<ArticleBody content="Run `npm install` first." />);
    const inline = container.querySelector("p > code");
    expect(inline?.textContent).toBe("npm install");
    expect(inline?.querySelector(".token")).toBeNull();
    expect(container.querySelector(".bl-codeblock")).toBeNull();
    expect(screen.queryByRole("button", { name: /copy/i })).toBeNull();
  });

  it("copies the exact code and announces it", async () => {
    vi.useFakeTimers();
    const writeText = stubClipboard(() => Promise.resolve());
    render(<ArticleBody content={fence("javascript", JS)} />);

    const button = screen.getByRole("button", { name: "Copy" });
    await act(async () => {
      fireEvent.click(button);
    });

    expect(writeText).toHaveBeenCalledWith(JS);
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    expect(button).toHaveTextContent("Copied");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(button).toHaveTextContent("Copy");
  });

  it("falls back to the copy command when the Clipboard API is refused", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")));
    const exec = vi.fn(() => true);
    Object.defineProperty(document, "execCommand", { configurable: true, value: exec });
    render(<ArticleBody content={fence("bash", "npm run build")} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });

    expect(exec).toHaveBeenCalledWith("copy");
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("says so when it can't copy", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")));
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    render(<ArticleBody content={fence("bash", "npm run build")} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });

    expect(screen.getByRole("status")).toHaveTextContent("Couldn’t copy");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("drops a pasted chat header and copies only the code", async () => {
    const writeText = stubClipboard(() => Promise.resolve());
    const pasted = 'Copy code\nJavascript\nimport { Account } from "appwrite";';
    const { container } = render(<ArticleBody content={fence("", pasted)} />);

    const block = container.querySelector(".bl-codeblock") as HTMLElement;
    expect(block.querySelector("pre")?.textContent).toBe('import { Account } from "appwrite";');
    // The fence had no language, so the header's one is used.
    expect(within(block).getByText("javascript")).toHaveClass("bl-codelang");
    expect(block.querySelector(".token.keyword")).not.toBeNull();

    await act(async () => {
      fireEvent.click(within(block).getByRole("button", { name: "Copy" }));
    });
    expect(writeText).toHaveBeenCalledWith('import { Account } from "appwrite";');
  });
});

describe("readFence", () => {
  it("keeps the fence's own language over the pasted one", () => {
    expect(readFence("language-ts", "Copy code\nJavascript\nlet a = 1;\n")).toEqual({
      code: "let a = 1;",
      language: "ts",
    });
  });

  it("drops a lone Copy code line but keeps a next line that isn't a language", () => {
    expect(readFence(undefined, "copy code\nnpm install\n")).toEqual({
      code: "npm install",
      language: null,
    });
  });

  it("changes nothing else", () => {
    const text = "Javascript\nCopy code\nconst a = 1;\n\n";
    expect(readFence("language-javascript", text)).toEqual({
      code: "Javascript\nCopy code\nconst a = 1;\n",
      language: "javascript",
    });
    expect(readFence(undefined, "const x = 'Copy code';\n").code).toBe("const x = 'Copy code';");
  });
});

beforeEach(() => {
  Reflect.deleteProperty(navigator, "clipboard");
});
