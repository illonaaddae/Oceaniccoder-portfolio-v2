/* global module, require */
// Finds what each imported CV item already is: a CV-only entry or a site
// record with the same name. Pure, so it is tested on its own and the apply
// step can run it again on the server instead of trusting the browser.

const { SECTION_COLLECTION, entryIdFor } = require("./model");

/** A name compared without case, spaces or punctuation. */
const normKey = (s) => (typeof s === "string" ? s.toLowerCase().replace(/[^a-z0-9]/g, "") : "");

const KEY_FIELD = {
  education: "org",
  experience: "org",
  projects: "title",
  certifications: "title",
};

/** The name a site record is known by, and the field that tells two of them apart. */
const SITE = {
  education: {
    key: (r) => r.institution,
    second: (r) => [r.degree, r.field].filter(Boolean).join(" in "),
  },
  experience: { key: (r) => r.company, second: (r) => r.role },
  projects: { key: (r) => r.title, second: () => "" },
  certifications: { key: (r) => r.title, second: () => "" },
};
const SECOND_FIELD = { education: "subtitle", experience: "title" };

function candidates(section, { sources, entries }) {
  const fromEntries = entries
    .filter((e) => e.section === section && !e.source)
    .map((e) => ({
      id: e.id,
      key: normKey(e.fields?.[KEY_FIELD[section]]),
      second: normKey(e.fields?.[SECOND_FIELD[section]]),
      secondText: e.fields?.[SECOND_FIELD[section]] ?? "",
      match: { entryId: e.id, label: e.fields?.[KEY_FIELD[section]] ?? "", source: null },
    }));
  const collection = SECTION_COLLECTION[section];
  const fromSite = (sources?.[collection] ?? []).map((r) => ({
    id: `${collection}:${r.$id}`,
    key: normKey(SITE[section].key(r)),
    second: normKey(SITE[section].second(r)),
    secondText: SITE[section].second(r),
    match: {
      entryId: entryIdFor(section, r.$id),
      label: SITE[section].key(r) ?? "",
      source: { collection, id: r.$id },
    },
  }));
  return [...fromEntries, ...fromSite];
}

const FILLER = new Set(["in", "of", "and", "the", "a", "an"]);
/** The words of a degree or role, for a loose comparison. */
const wordsOf = (value) =>
  new Set(
    (typeof value === "string" ? value.toLowerCase().split(/[^a-z0-9]+/) : []).filter(
      (w) => w && !FILLER.has(w),
    ),
  );
const shared = (a, b) => [...a].filter((w) => b.has(w)).length;

/**
 * Each proposal item with its key (`section:index`) and its match, or null.
 * CV-only entries are tried before site records, and no record is matched
 * twice. Within a name, first every item whose degree or role matches a
 * record exactly takes it; then the rest take the record sharing the most
 * words with their degree or role, or the only record left with that name.
 * With two or more left and none sharing a word, the item stays unmatched
 * rather than guessing.
 */
function matchProposal(proposal, { sources, entries }) {
  const out = [];
  for (const section of Object.keys(KEY_FIELD)) {
    const pool = candidates(section, { sources, entries });
    const used = new Set();
    const items = (proposal[section] ?? []).map((item, index) => ({
      item,
      index,
      key: normKey(item.fields[KEY_FIELD[section]]),
      second: item.fields[SECOND_FIELD[section]] ?? "",
      pick: null,
    }));
    const open = (it) => pool.filter((c) => c.key && c.key === it.key && !used.has(c.id));
    const take = (it, c) => {
      it.pick = c;
      used.add(c.id);
    };
    for (const it of items) {
      const exact = normKey(it.second) && open(it).find((c) => c.second === normKey(it.second));
      if (exact) take(it, exact);
    }
    for (const it of items.filter((i) => !i.pick)) {
      const left = open(it);
      if (left.length === 1) take(it, left[0]);
      else if (left.length > 1) {
        const words = wordsOf(it.second);
        const scored = left.map((c) => ({ c, n: shared(words, wordsOf(c.secondText)) }));
        const best = Math.max(...scored.map((x) => x.n));
        const top = scored.filter((x) => x.n === best);
        if (best > 0 && top.length === 1) take(it, top[0].c);
      }
    }
    for (const it of items)
      out.push({
        key: `${section}:${it.index}`,
        section,
        fields: it.item.fields,
        text: it.item.text,
        match: it.pick ? it.pick.match : null,
      });
  }
  return out;
}

module.exports = { matchProposal, normKey };
