/* global module, require */
// Turns the text of the owner's current CV into a proposal for the CV store
// with one AI call. Only /api/cv's importPreview action uses this, behind the
// admin role. Nothing here stores anything.
//
// Contact details never reach the provider: splitContacts takes every line
// holding a phone number or an email address out first, and every link, and
// parseImport refuses an answer that still carries one.

const { HttpError } = require("../http");
const { requestCompletion } = require("./draft");

const MAX_TOKENS = 12_000;
// The SWA proxy cuts a request at about 45 s, and the action reads and
// writes Cosmos around the call.
const DEADLINE_MS = 38_000;
const TEXT_MAX = 20_000;
const FIELD_MAX = 160;
const ROLE_LINE_MAX = 160;
const BULLET_MAX = 300;
const MAX_BULLETS = 6;

const EMAIL = /[^\s@|,;:<>()]+@[^\s@|,;:<>()]+\.[a-z]{2,}/i;
const FULL_LINK = /\b(?:https?:\/\/|mailto:)\S+/gi;
// A bare address on a few hosts and top-level domains, lower case so that
// "ASP.NET" stays text.
const BARE_LINK =
  /(?<![\w@./])(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|dev|io|me|org|net|app)(?![a-z0-9-])(?:\/\S*)?/g;
const PHONE_RUN = /\+?\d[\d\s().-]{6,}\d/g;
const PROFILE_HOST = /(?:^|\.)(?:linkedin|github)\.com(?:\/|$)/i;
const LINK_MAX = 300;

class ImportRejected extends Error {}

const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/;
const NANP = /^\d{3}[-.\s]\d{3}[-.\s]\d{4}$/;

/**
 * True when the text holds a phone number: 9 to 15 digits that start with +,
 * 0 or a bracket, or read 555-123-4567. Year ranges, ISBNs and big numbers
 * in a CV's prose are not phone numbers.
 */
function hasPhone(text) {
  return [...text.matchAll(PHONE_RUN)].some((m) => {
    const run = m[0];
    const digits = run.replace(/\D/g, "").length;
    if (digits < 9 || digits > 15) return false;
    if (run.startsWith("+")) return true;
    if (YEAR.test(run)) return false;
    return run.startsWith("0") || text[m.index - 1] === "(" || NANP.test(run.trim());
  });
}

function hasContact(text) {
  return EMAIL.test(text) || hasPhone(text);
}

function linkLabel(url) {
  if (url.startsWith("mailto:")) return "Email";
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (host.endsWith("linkedin.com")) return "LinkedIn";
  if (host.endsWith("github.com")) return "GitHub";
  return host;
}

/**
 * The CV text without its contact details, and those details: lines holding
 * a phone number or an email address, and links (labelled, https added).
 */
function splitContacts(text) {
  const kept = [];
  const lines = [];
  const links = [];
  const seen = new Set();
  const addLink = (raw) => {
    const url = /^(https?:|mailto:)/i.test(raw)
      ? raw.replace(/^http:/i, "https:")
      : `https://${raw}`;
    const clean = url.replace(/[.,;)]+$/, "");
    // The same page typed bare and kept as a link, with or without www.
    const key = clean
      .toLowerCase()
      .replace(/^https:\/\/(www\.)?/, "")
      .replace(/\/$/, "");
    if (clean.length > LINK_MAX || seen.has(key)) return;
    try {
      links.push({ label: linkLabel(clean), url: clean });
      seen.add(key);
    } catch {
      // Not a URL after all; it is dropped with its line.
    }
  };
  for (const line of text.split(/\r?\n/)) {
    // Full links first; then links and emails are blanked so part of an
    // email address is never read as a bare link.
    const full = line.match(FULL_LINK) ?? [];
    const blanked = line.replace(FULL_LINK, " ").replace(new RegExp(EMAIL.source, "gi"), " ");
    const bare = blanked.match(BARE_LINK) ?? [];
    const hasWords = (text) =>
      /[a-z]{3,}/i.test(
        text
          .replace(new RegExp(EMAIL.source, "gi"), "")
          .replace(/\b(linkedin|github|portfolio)\b/gi, ""),
      );
    const without = (text, parts) => parts.reduce((t, f) => t.replace(f, ""), text);
    // A bare address is a contact link when it is a profile site or alone on
    // its line; inside a sentence ("built on myapp.vercel.app", "socket.io")
    // it is CV text.
    const alone = !hasWords(without(line, [...full, ...bare]));
    const found = [...full, ...bare.filter((b) => alone || PROFILE_HOST.test(b))];
    found.forEach(addLink);
    const rest = without(line, found).trim();
    if (hasContact(rest)) lines.push(clip(rest.replace(/^[|,;\s]+|[|,;\s]+$/g, ""), FIELD_MAX));
    else if (found.length === 0) kept.push(line);
    else if (hasWords(rest)) kept.push(rest);
  }
  return { text: kept.join("\n").trim(), lines, links };
}

const SHAPE = {
  education: ["org", "location", "subtitle", "period", "expectedGraduation", "gpa", "gpaScale"],
  experience: ["org", "location", "title", "period"],
  projects: ["title", "period", "subtitle"],
  certifications: ["title", "issuer", "label", "date"],
};
const REQUIRED = {
  education: "org",
  experience: "org",
  projects: "title",
  certifications: "title",
};
const TEXT_SECTIONS = new Set(["experience", "projects"]);

const SYSTEM = [
  "You turn the text of a CV into one JSON object and nothing else, shaped like",
  '{"header": {"name": "", "title": "", "location": ""},',
  ' "education": [{"org": "", "location": "", "subtitle": "", "period": "", "expectedGraduation": "", "gpa": "", "gpaScale": ""}],',
  ' "experience": [{"org": "", "location": "", "title": "", "period": "", "roleLine": "", "bullets": [""]}],',
  ' "projects": [{"title": "", "period": "", "subtitle": "", "roleLine": "", "bullets": [""]}],',
  ' "certifications": [{"title": "", "issuer": "", "label": "", "date": ""}],',
  ' "awards": [{"title": "", "issuer": "", "year": ""}],',
  ' "coCurricular": [{"org": "", "location": "", "title": "", "period": "", "bullets": [""]}],',
  ' "skills": [{"label": "", "items": ""}],',
  ' "footnotes": [""]}',
  "Rules:",
  "- Copy the CV's own wording. Never invent, reword, summarise or add anything.",
  "- Leave a field out when the CV doesn't give it. Keep dates exactly as written.",
  "- education.subtitle is the degree. experience.title is the job title.",
  "- projects.roleLine is the line under a project's title, such as",
  '  "Personal project | Web app | Full-stack developer". experience.roleLine only if the CV has one.',
  "- bullets are the bullet points, one string each, in order.",
  "- skills.label is the text before the colon and skills.items the list after it.",
  "- Leave out contact details and references.",
].join("\n");

/** The chat messages for one import. */
function buildImportMessages(text) {
  const body = text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}…` : text;
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: `The CV text:\n${body}` },
  ];
}

// One line each: a value the AI split over lines or with tabs is joined.
const str = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
// Em and en dashes in prose become commas; a range between digits stays.
const tidy = (s) =>
  s
    .replace(/(\d)\s*[—–]\s*(\d)/g, "$1\uE000$2")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\uE000/g, "–")
    .trim();

function list(value) {
  return Array.isArray(value) ? value.filter((v) => v && typeof v === "object") : [];
}

function bulletList(value) {
  return (Array.isArray(value) ? value : [])
    .map((b) => clip(tidy(str(b)), BULLET_MAX))
    .filter(Boolean)
    .slice(0, MAX_BULLETS);
}

function required(value, what) {
  const out = clip(str(value), FIELD_MAX);
  if (!out) throw new ImportRejected(`${what} is missing`);
  return out;
}

function item(section, raw) {
  const fields = {};
  for (const key of SHAPE[section]) {
    const value = clip(str(raw[key]), FIELD_MAX);
    if (value) fields[key] = value;
  }
  // An item without its name is left out rather than failing the whole CV.
  if (!fields[REQUIRED[section]]) return null;
  if (!TEXT_SECTIONS.has(section)) return { fields, text: null };
  const bullets = bulletList(raw.bullets);
  // The AI often files a project's "Client project | Web app" line as its
  // subtitle; the role line is what the CV prints there, so it is used.
  const given = str(raw.roleLine) || (section === "projects" ? (fields.subtitle ?? "") : "");
  const roleLine = clip(tidy(given), ROLE_LINE_MAX);
  return { fields, text: bullets.length || roleLine ? { roleLine, bullets } : null };
}

/** The proposal in a model's answer, or ImportRejected. A ```json fence is allowed. */
function parseImport(answer) {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(answer.trim());
  let data;
  try {
    data = JSON.parse(fenced ? fenced[1] : answer.trim());
  } catch {
    throw new ImportRejected("not JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new ImportRejected("not an object");
  if (hasContact(JSON.stringify(data))) throw new ImportRejected("carries contact details");
  const header = data.header && typeof data.header === "object" ? data.header : {};
  const out = {
    header: {
      name: clip(str(header.name), 80),
      title: clip(str(header.title), 120),
      location: clip(str(header.location), FIELD_MAX),
    },
  };
  for (const section of Object.keys(SHAPE))
    out[section] = list(data[section])
      .map((raw) => item(section, raw))
      .filter(Boolean);
  const named = (key) => (raw) => Boolean(str(raw[key]));
  out.awards = list(data.awards)
    .filter(named("title"))
    .map((a) => ({
      title: required(a.title, "an award's title"),
      issuer: clip(str(a.issuer), FIELD_MAX),
      year: clip(str(a.year), 40),
    }));
  out.coCurricular = list(data.coCurricular)
    .filter(named("org"))
    .map((c) => ({
      org: required(c.org, "an activity's organisation"),
      location: clip(str(c.location), FIELD_MAX),
      title: clip(str(c.title), FIELD_MAX),
      period: clip(str(c.period), 80),
      bullets: bulletList(c.bullets),
    }));
  out.skills = list(data.skills)
    .filter((s) => named("label")(s) && named("items")(s))
    .map((s) => ({
      label: clip(required(s.label, "a skills label"), 60),
      items: clip(required(s.items, "a skills list"), 600),
    }));
  out.footnotes = (Array.isArray(data.footnotes) ? data.footnotes : [])
    .map((f) => clip(str(f), 300))
    .filter(Boolean)
    .slice(0, 6);
  return out;
}

/**
 * Returns `importCv(text)`, which asks the model once and returns the checked
 * proposal with what it cost. No retry: the call has to fit the proxy's time.
 */
function createImporter({ config, fetch, now = Date.now, deadlineMs = DEADLINE_MS }) {
  return async function importCv(text) {
    if (!config.enabled)
      throw new HttpError(503, "The AI isn't set up. Add CV_AI_API_KEY in Azure.");
    const started = now();
    const { content, usage } = await requestCompletion({
      config,
      fetch,
      messages: buildImportMessages(text),
      maxTokens: MAX_TOKENS,
      deadlineMs,
    });
    let proposal;
    try {
      proposal = parseImport(typeof content === "string" ? content : "");
    } catch (err) {
      if (err instanceof ImportRejected)
        throw new HttpError(502, "The AI's answer couldn't be used. Try again.");
      throw err;
    }
    return {
      ...proposal,
      usage: {
        model: config.model,
        ms: now() - started,
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
      },
    };
  };
}

// A first line with any of these is a heading or a job title, not a name.
const NOT_NAME_WORDS = new Set(
  (
    "curriculum vitae resume résumé cv of profile summary professional personal " +
    "experience work employment history education skills contact details objective " +
    "about career engineer developer designer manager analyst consultant " +
    "software senior junior intern student"
  ).split(" "),
);

/**
 * The name on a CV's first line, for when the AI leaves it out: two to five
 * words of letters, as most CVs open, with no heading or job title word.
 * Capitals are written the usual way. Anything else gives "", and the owner
 * types the name herself.
 */
function nameFromFirstLine(text) {
  const first = (text.split(/\r?\n/).find((l) => l.trim()) ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");
  const words = first.split(" ");
  if (first.length > 60 || words.length < 2 || words.length > 5) return "";
  if (words.some((w) => NOT_NAME_WORDS.has(w.toLowerCase()))) return "";
  if (!words.every((w) => /^\p{L}[\p{L}\p{M}.'’-]*$/u.test(w))) return "";
  if (first !== first.toUpperCase()) return first;
  return words
    .map((w) => w.toLowerCase().replace(/(^|[-'’.])\p{L}/gu, (c) => c.toUpperCase()))
    .join(" ");
}

// Bullet marks only: a line starting with "-" or "*" is too often a wrapped
// line ("data-\ndriven") to read as a new point.
const BULLET_START = /^\s*[•●▪◦‣∙]\s*/;
const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// "AmaliTech (National Service) | Platform | Role" is a project's role line.
const isRoleLine = (line) => line.includes("|");
const ENDS_WITH_DATE = /(\b(19|20)\d{2}|present|current|now)$/i;
const isAllCaps = (line) => /\p{L}{3}/u.test(line) && line === line.toUpperCase();

/**
 * The proposal with each experience and project item given the CV's own
 * points, word for word, wherever its heading is found in the CV text. The AI
 * is told to copy them but sometimes rewords, merges or drops some.
 */
function restoreBullets(proposal, text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const name = { experience: "org", projects: "title" };
  const keys = [];
  for (const section of ["experience", "projects"])
    for (const item of proposal[section] ?? []) {
      const key = squash(item.fields[name[section]] ?? "");
      if (key.length >= 3) keys.push(key);
    }
  // The heading of `key`, and not of a longer title that starts the same.
  const headingOf = (line, key) => {
    const flat = squash(line);
    return (
      !isRoleLine(line) &&
      flat.startsWith(key) &&
      !keys.some((k) => k.length > key.length && k.startsWith(key) && flat.startsWith(k))
    );
  };
  const isBoundary = (line) =>
    !isRoleLine(line) && (isAllCaps(line) || keys.some((k) => headingOf(line, k)));
  const used = new Set();

  const pointsUnder = (key) => {
    const at = lines.findIndex((l, i) => !used.has(i) && headingOf(l, key));
    if (at < 0) return [];
    used.add(at);
    const found = [];
    for (let i = at + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      if (BULLET_START.test(line)) {
        found.push(line.replace(BULLET_START, ""));
        continue;
      }
      if (isBoundary(line)) break;
      const last = found.length - 1;
      if (last < 0) {
        // Up to two lines (dates, role line) between the heading and the first point.
        if (i - at > 2) break;
        continue;
      }
      // Any other line wraps the point, even a new sentence, unless it reads
      // like the next item: a role line, or a heading ending in its dates.
      if (isRoleLine(line) || ENDS_WITH_DATE.test(line)) break;
      found[last] += ` ${line}`;
    }
    return found;
  };

  const out = { ...proposal };
  for (const section of ["experience", "projects"]) {
    out[section] = (proposal[section] ?? []).map((item) => {
      const key = squash(item.fields[name[section]] ?? "");
      const own = key.length >= 3 ? bulletList(pointsUnder(key)) : [];
      if (!own.length) return item;
      return { ...item, text: { roleLine: item.text?.roleLine ?? "", bullets: own } };
    });
  }
  return out;
}

module.exports = {
  splitContacts,
  restoreBullets,
  nameFromFirstLine,
  buildImportMessages,
  parseImport,
  createImporter,
  hasContact,
  ImportRejected,
};
