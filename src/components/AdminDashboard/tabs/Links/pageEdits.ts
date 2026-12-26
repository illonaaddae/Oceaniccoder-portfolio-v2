// Pure, immutable edits to a LinksPage for the Links tab. Every function
// returns a new page and leaves the one it was given (and DEFAULT_LINKS_PAGE,
// which the first read copies) untouched.
import type { LinkIcon, LinkItem, LinkSection, LinksPage } from "@/redesign/links/model";

/** The server's caps (api/shared/linksPage.js), for maxLength and counters. */
export const LIMITS = { title: 80, subtitle: 120, bio: 400, sections: 30, items: 50 } as const;

export type ItemSection = Extract<LinkSection, { kind: "section" }>;

/** Every id on the page: sections and items share one space with the tap counts. */
export function allIds(page: LinksPage): Set<string> {
  const ids = new Set<string>();
  for (const s of page.sections) {
    ids.add(s.id);
    if (s.kind === "section") for (const i of s.items) ids.add(i.id);
  }
  return ids;
}

function swap<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function moveSection(page: LinksPage, id: string, dir: -1 | 1): LinksPage {
  const index = page.sections.findIndex((s) => s.id === id);
  const sections = swap(page.sections, index, dir);
  return sections === page.sections ? page : { ...page, sections };
}

function mapItems(
  page: LinksPage,
  sectionId: string,
  fn: (items: LinkItem[]) => LinkItem[],
): LinksPage {
  return {
    ...page,
    sections: page.sections.map((s) =>
      s.id === sectionId && s.kind === "section" ? { ...s, items: fn(s.items) } : s,
    ),
  };
}

export function moveItem(
  page: LinksPage,
  sectionId: string,
  itemId: string,
  dir: -1 | 1,
): LinksPage {
  return mapItems(page, sectionId, (items) =>
    swap(
      items,
      items.findIndex((i) => i.id === itemId),
      dir,
    ),
  );
}

export function setSectionVisible(page: LinksPage, id: string, visible: boolean): LinksPage {
  return {
    ...page,
    sections: page.sections.map((s) => (s.id === id ? { ...s, visible } : s)),
  };
}

export function setItemVisible(
  page: LinksPage,
  sectionId: string,
  itemId: string,
  visible: boolean,
): LinksPage {
  return mapItems(page, sectionId, (items) =>
    items.map((i) => (i.id === itemId ? { ...i, visible } : i)),
  );
}

/** Replaces the item with the same id, or adds it at the end of the section. */
export function putItem(page: LinksPage, sectionId: string, item: LinkItem): LinksPage {
  return mapItems(page, sectionId, (items) =>
    items.some((i) => i.id === item.id)
      ? items.map((i) => (i.id === item.id ? item : i))
      : [...items, item],
  );
}

/** Takes the item off the page; a featured item stops being featured. */
export function removeItem(page: LinksPage, sectionId: string, itemId: string): LinksPage {
  const next = mapItems(page, sectionId, (items) => items.filter((i) => i.id !== itemId));
  return next.featuredId === itemId ? { ...next, featuredId: null } : next;
}

/** Sections she can delete: her own, never the built-in blocks or Socials. */
export const canDeleteSection = (s: LinkSection): s is ItemSection =>
  s.kind === "section" && s.id !== "socials";

/** Takes a section and its items off the page; a featured item among them stops being featured. */
export function removeSection(page: LinksPage, id: string): LinksPage {
  const gone = page.sections.find((s) => s.id === id);
  if (!gone || !canDeleteSection(gone)) return page;
  const sections = page.sections.filter((s) => s.id !== id);
  const featuredGone = gone.items.some((i) => i.id === page.featuredId);
  return { ...page, sections, featuredId: featuredGone ? null : page.featuredId };
}

/** Replaces the section with the same id (keeping its items), or adds it at the end. */
export function putSection(
  page: LinksPage,
  section: Pick<ItemSection, "id" | "title" | "layout">,
): LinksPage {
  const existing = page.sections.find((s) => s.id === section.id);
  if (!existing) {
    const added: ItemSection = { ...section, kind: "section", visible: true, items: [] };
    return { ...page, sections: [...page.sections, added] };
  }
  return {
    ...page,
    sections: page.sections.map((s) =>
      s.id === section.id && s.kind === "section"
        ? { ...s, title: section.title, layout: section.layout }
        : s,
    ),
  };
}

const HOST_ICONS: [RegExp, LinkIcon][] = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)github\.com$/, "github"],
  [/(^|\.)(x\.com|twitter\.com)$/, "x"],
  [/^open\.spotify\.com$/, "spotify"],
  [/^music\.apple\.com$/, "applemusic"],
];

/** The icon a pasted link points to, by its host; none when it isn't a known one. */
export function iconForUrl(url: string): LinkIcon | undefined {
  const value = url.trim();
  if (/^mailto:/i.test(value)) return "mail";
  if (!/^https:\/\//i.test(value)) return undefined;
  try {
    const host = new URL(value).hostname.toLowerCase();
    return HOST_ICONS.find(([re]) => re.test(host))?.[1];
  } catch {
    return undefined;
  }
}

/** Where a link goes, short: "instagram.com", "/about", "hello@…". */
export function destinationOf(url: string): string {
  const value = url.trim();
  if (/^mailto:/i.test(value)) return value.slice(7);
  if (value.startsWith("/")) return value;
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

/** The per-platform links (spec, "Where visitors come from"). */
export const PLATFORM_LINKS: { label: string; url: string }[] = [
  ["Instagram", "instagram"],
  ["LinkedIn", "linkedin"],
  ["TikTok", "tiktok"],
  ["YouTube", "youtube"],
  ["X", "x"],
  ["GitHub", "github"],
].map(([label, source]) => ({
  label,
  url: `https://oceaniccoder.dev/links?utm_source=${source}`,
}));
