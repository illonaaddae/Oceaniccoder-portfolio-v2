// The /links page is one settings row whose `value` is a JSON string: the bio,
// the featured item, the header style and the sections. /api/manage checks it before saving, and
// /api/data strips what's hidden before a visitor sees it.

const { Invalid } = require("./adminData");
// An item's id is the prop of its link_tap event, so it must pass that check.
const { SLUG } = require("./analytics/validate");

const LINKS_PAGE_KEY = "links_page";

const MAX = { title: 80, subtitle: 120, icon: 40, bio: 400, sections: 30, items: 50 };
// https, mailto or a path on this site. Browsers read "//" and "/\" as another
// site, so neither counts as a path.
const LINK = /^(https:\/\/[^\s]+|mailto:[^\s]+|\/(?![/\\])[^\s]*)$/i;
const BLOCKS = ["message", "blog", "website"];
// What a visitor may be sent. A new field stays private until it is listed here.
const PUBLIC_FIELDS = {
  page: ["version", "bio", "featuredId", "header", "sections"],
  header: ["style", "photoUrl"],
  section: ["id", "kind", "block", "title", "visible", "layout", "items"],
  item: ["id", "title", "url", "subtitle", "icon", "imageUrl", "size", "visible"],
};

function need(ok, message) {
  if (!ok) throw new Invalid(message);
}

function object(value, name) {
  need(value && typeof value === "object" && !Array.isArray(value), `${name} must be an object`);
  return value;
}

function list(value, name, max) {
  need(Array.isArray(value), `${name} must be a list`);
  need(value.length <= max, `${name}: ${max} at most`);
  return value;
}

function text(value, name, max = Infinity) {
  need(typeof value === "string", `${name} must be text`);
  need(value.length <= max, `${name} is longer than ${max} characters`);
  return value;
}

function oneOf(value, name, allowed) {
  need(allowed.includes(value), `${name} must be ${allowed.join(" or ")}`);
  return value;
}

function flag(value, name) {
  need(typeof value === "boolean", `${name} must be true or false`);
  return value;
}

function id(value, name) {
  need(typeof value === "string" && value, `${name} is missing its id`);
  need(SLUG.test(value), `${name}'s id must be 1 to 40 of a-z, 0-9, - or _`);
  return value;
}

/** Whether `value` is an https address with a host. */
function isHttps(value) {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

/** Whether a trimmed `url` is a link a visitor may follow. */
const linkOk = (url) => LINK.test(url) && (!/^https:/i.test(url) || isHttps(url));

/** Whether `value` is an https address or empty (an image or photo). */
const imageOk = (value) => value === "" || (typeof value === "string" && isHttps(value));

function link(value, title) {
  const url = typeof value === "string" ? value.trim() : "";
  need(linkOk(url), `The link for "${title}" must start with https://, mailto: or /`);
  return url;
}

function imageUrl(value, title) {
  need(imageOk(value), `The image for "${title}" must be an https:// address`);
  return value;
}

/** A page saved before header styles existed has the round photo. */
function checkHeader(raw) {
  if (raw === undefined) return { style: "round", photoUrl: "" };
  const header = object(raw, "The header");
  const style = oneOf(header.style, "The header style", ["round", "hero"]);
  const photoUrl = text(header.photoUrl, "The header photo").trim();
  need(photoUrl === "" || isHttps(photoUrl), "The header photo must be an https:// address");
  return { style, photoUrl };
}

function checkItem(raw) {
  const item = object(raw, "An item");
  const title = text(item.title, "An item title", MAX.title);
  return {
    id: id(item.id, "An item"),
    title,
    url: link(item.url, title),
    subtitle: text(item.subtitle, "A subtitle", MAX.subtitle),
    ...(item.icon !== undefined && { icon: text(item.icon, "An icon", MAX.icon) }),
    ...(item.imageUrl !== undefined && { imageUrl: imageUrl(item.imageUrl, title) }),
    size: oneOf(item.size, "An item size", ["full", "half"]),
    visible: flag(item.visible, "An item's visible flag"),
  };
}

function checkSection(raw) {
  const section = object(raw, "A section");
  const kind = oneOf(section.kind, "A section kind", ["section", "block"]);
  const checked = {
    id: id(section.id, "A section"),
    kind,
    title: text(section.title, "A section title", MAX.title),
    visible: flag(section.visible, "A section's visible flag"),
  };
  if (kind === "block") {
    return { ...checked, block: oneOf(section.block, "A block", BLOCKS) };
  }
  if (section.layout !== undefined) {
    checked.layout = oneOf(section.layout, "A layout", ["cards", "list"]);
  }
  return { ...checked, items: list(section.items, "Items", MAX.items).map(checkItem) };
}

/**
 * The page held in a saved `value`, without unknown keys (older and newer
 * dashboards share the row). Throws Invalid on anything else.
 */
function validateLinksPage(value) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Invalid("The links page must be JSON");
  }
  const page = object(parsed, "The links page");
  need(page.version === 1, "The links page version must be 1");
  const bio = text(page.bio, "The bio", MAX.bio);
  const sections = list(page.sections, "Sections", MAX.sections).map(checkSection);
  const featuredId = page.featuredId;
  need(
    featuredId === null || sections.some((s) => s.items?.some((i) => i.id === featuredId)),
    "The featured link doesn't match any item",
  );
  return { version: 1, bio, featuredId, header: checkHeader(page.header), sections };
}

const shown = (entry) => entry && entry.visible !== false;

const pick = (entry, fields) =>
  Object.fromEntries(fields.filter((f) => Object.hasOwn(entry, f)).map((f) => [f, entry[f]]));

/**
 * An item a visitor may get, or null. A row saved before these checks existed
 * can hold anything, so the link and image are checked again here: an item
 * whose link isn't allowed is dropped, and an image that isn't https is blanked.
 */
function publicItem(item) {
  const url = typeof item.url === "string" ? item.url.trim() : "";
  if (!linkOk(url)) return null;
  const copy = { ...pick(item, PUBLIC_FIELDS.item), url };
  if (Object.hasOwn(copy, "imageUrl") && !imageOk(copy.imageUrl)) copy.imageUrl = "";
  return copy;
}

function publicSection(section) {
  const copy = pick(section, PUBLIC_FIELDS.section);
  if (copy.kind === "section" && Array.isArray(copy.items)) {
    copy.items = copy.items
      .filter((i) => shown(i) && typeof i === "object")
      .map(publicItem)
      .filter(Boolean);
  } else {
    delete copy.items;
  }
  return copy;
}

/**
 * `value` without hidden sections, hidden items and unknown keys, so they never
 * reach a visitor. Anything that isn't a links page becomes "null", so none of
 * it reaches a visitor; the page then shows its starting content.
 */
function publicHeader(header) {
  const copy = pick(header, PUBLIC_FIELDS.header);
  if (Object.hasOwn(copy, "photoUrl") && !imageOk(copy.photoUrl)) copy.photoUrl = "";
  return copy;
}

function publicLinksPage(value) {
  let page;
  try {
    page = JSON.parse(value);
  } catch {
    return "null";
  }
  if (!Array.isArray(page?.sections)) return "null";
  const sections = page.sections.filter(shown).map(publicSection);
  const featured = sections.some((s) => s.items?.some((i) => i.id === page.featuredId));
  return JSON.stringify({
    ...pick(page, PUBLIC_FIELDS.page),
    ...(page.header && typeof page.header === "object" && { header: publicHeader(page.header) }),
    featuredId: featured ? page.featuredId : null,
    sections,
  });
}

module.exports = { LINKS_PAGE_KEY, validateLinksPage, publicLinksPage };
