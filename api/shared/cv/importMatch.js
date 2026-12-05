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
      match: { entryId: e.id, label: e.fields?.[KEY_FIELD[section]] ?? "", source: null },
    }));
  const collection = SECTION_COLLECTION[section];
  const fromSite = (sources?.[collection] ?? []).map((r) => ({
    id: `${collection}:${r.$id}`,
    key: normKey(SITE[section].key(r)),
    second: normKey(SITE[section].second(r)),
    match: {
      entryId: entryIdFor(section, r.$id),
      label: SITE[section].key(r) ?? "",
      source: { collection, id: r.$id },
    },
  }));
  return [...fromEntries, ...fromSite];
}

/**
 * Each proposal item with its key (`section:index`) and its match, or null.
 * CV-only entries are tried before site records, a same-named record whose
 * second field (degree, role) also matches is preferred, and no record is
 * matched twice.
 */
function matchProposal(proposal, { sources, entries }) {
  const out = [];
  for (const section of Object.keys(KEY_FIELD)) {
    const pool = candidates(section, { sources, entries });
    const used = new Set();
    (proposal[section] ?? []).forEach((item, index) => {
      const key = normKey(item.fields[KEY_FIELD[section]]);
      const second = normKey(item.fields[SECOND_FIELD[section]]);
      const named = pool.filter((c) => c.key && c.key === key && !used.has(c.id));
      const pick = named.find((c) => second && c.second === second) ?? named[0] ?? null;
      if (pick) used.add(pick.id);
      out.push({
        key: `${section}:${index}`,
        section,
        fields: item.fields,
        text: item.text,
        match: pick ? pick.match : null,
      });
    });
  }
  return out;
}

module.exports = { matchProposal, normKey };
