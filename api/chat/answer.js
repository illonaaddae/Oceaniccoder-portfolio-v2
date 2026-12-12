// Turns the model's structured output into the HTTP reply: the answer text,
// cleaned to house style, and only sources that exist in the page list.

const MAX_SOURCES = 3;

/** What the visitor sees when the model gives nothing usable. */
const FALLBACK = "I don't have that. You can ask Illona through Say hello.";

/** The fallback reply, citing the Say hello page when the knowledge has it. */
function fallbackAnswer(pages) {
  const hello = pages.find((p) => p.id === "hello");
  return { reply: FALLBACK, sources: hello ? [hello] : [] };
}

/** Plain text only: no markdown markers, and no em or en dashes. */
function cleanText(s) {
  return String(s ?? "")
    .replace(/\*\*|__/g, "")
    .replace(/^[ \t]*(?:#{1,6}|[-*])[ \t]+/gm, "")
    .replace(/[ \t]*[\u2013\u2014][ \t]*/g, " - ")
    .replace(/ {2,}/g, " ")
    .trim();
}

/**
 * A reply cut off by max_tokens is partial JSON. Pull out the answer text
 * written so far, cut back to the last full sentence when there is one.
 */
function partialAnswer(raw) {
  const m = /^\s*\{\s*"answer"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(raw);
  if (!m) return null;
  let text = m[1];
  // A dangling backslash or half-written \u escape at the cut is dropped.
  text = text.replace(/\\(?:u[0-9a-fA-F]{0,3})?$/, "");
  try {
    text = JSON.parse(`"${text}"`);
  } catch {
    return null;
  }
  const end = Math.max(text.lastIndexOf(". "), text.lastIndexOf("! "), text.lastIndexOf("? "));
  const last = /[.!?]$/.test(text.trim()) ? text.trim().length : end >= 0 ? end + 1 : -1;
  return last > 0 ? text.slice(0, last) : text;
}

/**
 * @param {string} raw the model's message content (JSON with answer and sources)
 * @param {{id: string, kind: string, label: string, path: string}[]} pages
 */
function parseAnswer(raw, pages) {
  // Text that isn't the expected JSON is shown as it is, unless cleaning
  // leaves nothing (only markdown markers): then the fallback, as below.
  const plain = (text) => {
    const reply = cleanText(text);
    return reply ? { reply, sources: [] } : fallbackAnswer(pages);
  };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return plain(partialAnswer(raw) ?? raw);
  }
  if (!parsed || typeof parsed.answer !== "string") return plain(raw);
  const byId = new Map(pages.map((p) => [p.id, p]));
  const sources = [];
  const ids = Array.isArray(parsed.sources) ? parsed.sources : [];
  for (const id of ids) {
    const page = byId.get(id);
    if (page && !sources.includes(page)) sources.push(page);
    if (sources.length === MAX_SOURCES) break;
  }
  const reply = cleanText(parsed.answer);
  if (!reply) return fallbackAnswer(pages);
  return { reply, sources };
}

module.exports = { parseAnswer, cleanText, fallbackAnswer, FALLBACK };
