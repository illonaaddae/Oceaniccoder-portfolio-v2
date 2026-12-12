// Turns the model's structured output into the HTTP reply: the answer text,
// cleaned to house style, and only sources that exist in the page list.

const MAX_SOURCES = 3;

/** Plain text only: no markdown markers, and no em or en dashes. */
function cleanText(s) {
  return String(s ?? "")
    .replace(/\*\*|__/g, "")
    .replace(/^[ \t]*(?:#{1,6}|[-*])[ \t]+/gm, "")
    .replace(/[ \t]*[–—][ \t]*/g, ", ")
    .trim();
}

/**
 * @param {string} raw the model's message content (JSON with answer and sources)
 * @param {{id: string, kind: string, label: string, path: string}[]} pages
 */
function parseAnswer(raw, pages) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { reply: cleanText(raw), sources: [] };
  }
  if (!parsed || typeof parsed.answer !== "string") {
    return { reply: cleanText(raw), sources: [] };
  }
  const byId = new Map(pages.map((p) => [p.id, p]));
  const sources = [];
  const ids = Array.isArray(parsed.sources) ? parsed.sources : [];
  for (const id of ids) {
    const page = byId.get(id);
    if (page && !sources.includes(page)) sources.push(page);
    if (sources.length === MAX_SOURCES) break;
  }
  return { reply: cleanText(parsed.answer), sources };
}

module.exports = { parseAnswer, cleanText };
