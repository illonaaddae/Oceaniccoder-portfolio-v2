/* global module, require */
// The institutions the payday brief may name: those licensed by the Bank of
// Ghana, the SEC Ghana or the NPRA, or the Ghana Stock Exchange. The seed
// (institutionsSeed.js) was taken from each regulator's own published list,
// with the page and the date it was checked; nothing on it is from memory.
// It is a starting list for her review, not legal confirmation of anyone's
// licence: she adds her own entries in Brief settings and can remove any.

const { SEED } = require("./institutionsSeed");
const { KINDS } = require("./brief");
const { HttpError } = require("../http");

const REGULATORS = ["BoG", "SEC", "NPRA", "GSE"];
const REMOVED_PREFIX = "institution-removed-";

const invalid = (message) => new HttpError(400, message);

function httpsUrl(value, label) {
  let url;
  try {
    url = new URL(typeof value === "string" ? value.trim() : "");
  } catch {
    throw invalid(`${label} must be a web address starting https://.`);
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw invalid(`${label} must be a web address starting https://.`);
  return url.href;
}

/** Her own entry's fields, or a 400 saying what to fix. */
function parseInstitution(input) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw invalid("Name must be 1 to 80 characters.");
  if (!REGULATORS.includes(input.regulator))
    throw invalid(
      "Choose who licenses it: Bank of Ghana, SEC Ghana, NPRA or Ghana Stock Exchange.",
    );
  const kinds = Array.isArray(input.kinds) ? [...new Set(input.kinds)] : [];
  if (!kinds.length || !kinds.every((k) => KINDS.includes(k)))
    throw invalid("Choose at least one thing it offers.");
  return { name, regulator: input.regulator, kinds, url: httpsUrl(input.url, "Website") };
}

/** A bank she can keep money at: licensed by the Bank of Ghana, with fixed deposits, not the Treasury. */
// The Treasury entry takes no fixed deposits, so banks that also sell
// Treasury bills still count.
const isBank = (i) => i.regulator === "BoG" && i.kinds.includes("fixed_deposit");

/**
 * The list the brief uses: the seed, minus seed entries she removed, plus
 * her own entries. Her entries are marked `own`.
 */
function allowList(docs) {
  const removed = new Set(
    docs.filter((d) => d.kind === "institution-removed").map((d) => d.seedId),
  );
  const own = docs
    .filter((d) => d.kind === "institution")
    .map(({ id, name, regulator, kinds, url, createdAt }) => ({
      id,
      name,
      regulator,
      kinds,
      url,
      checkedOn: createdAt.slice(0, 10),
      own: true,
    }));
  return [...SEED.filter((s) => !removed.has(s.id)), ...own];
}

module.exports = { SEED, REGULATORS, REMOVED_PREFIX, parseInstitution, allowList, isBank };
