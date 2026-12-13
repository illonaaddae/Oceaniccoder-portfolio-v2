import { resolveLanguage } from "@/lib/prismLight";

export type Fence = {
  /** The code exactly as a reader should copy it. */
  code: string;
  /** The fence's language name as written, lower-cased, or null. */
  language: string | null;
};

const COPY_LINE = /^\s*copy code\s*$/i;

/**
 * A fenced block's code and language, read from Markdown's `language-x`
 * class and the block's text (its closing newline dropped).
 *
 * Code pasted from a chat app can start with the app's own header: a
 * "Copy code" line, then a line naming the language ("Javascript"). Those
 * two lines are dropped here, at render time only, and the named language is
 * used when the fence had none. Blank lines before and after the code go
 * too, so the block doesn't open on empty space. Nothing else changes.
 */
export function readFence(className: string | undefined, text: string): Fence {
  const fromClass = /(?:^|\s)language-(\S+)/.exec(className ?? "")?.[1]?.toLowerCase() ?? null;
  let code = text.replace(/\n$/, "");
  let language = fromClass;

  const lines = code.split("\n");
  if (lines.length > 1 && COPY_LINE.test(lines[0])) {
    let drop = 1;
    const named = lines[1].trim();
    if (named && resolveLanguage(named)) {
      drop = 2;
      language ??= named.toLowerCase();
    }
    code = lines.slice(drop).join("\n");
  }
  code = code.replace(/^(?:[ \t]*\n)+/, "").replace(/(?:\n[ \t]*)+$/, "");
  return { code, language };
}
