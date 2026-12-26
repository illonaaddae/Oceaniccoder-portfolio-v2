// The /links page as the site and the dashboard see it. The server checks and
// strips the saved copy in api/shared/linksPage.js; keep the two in step.

import { PERSON } from "../data";

export type LinkIcon =
  | "instagram"
  | "linkedin"
  | "youtube"
  | "tiktok"
  | "github"
  | "x"
  | "spotify"
  | "applemusic"
  | "mail"
  | "user"
  | "pen"
  | "quote"
  | "globe"
  | "link"
  | "tool";

export type LinkItem = {
  id: string;
  title: string;
  url: string;
  subtitle: string;
  icon?: LinkIcon;
  imageUrl?: string;
  size: "full" | "half";
  visible: boolean;
};

export type LinkSection =
  | {
      id: string;
      kind: "section";
      title: string;
      visible: boolean;
      layout: "cards" | "list";
      items: LinkItem[];
    }
  | {
      id: string;
      kind: "block";
      block: "message" | "blog" | "website";
      title: string;
      visible: boolean;
    };

export type LinkHeader = { style: "round" | "hero"; photoUrl: string };

export type LinksPage = {
  version: 1;
  bio: string;
  featuredId: string | null;
  header: LinkHeader;
  sections: LinkSection[];
};

const item = (
  id: string,
  title: string,
  url: string,
  icon: LinkIcon,
  subtitle = "",
  size: LinkItem["size"] = "full",
): LinkItem => ({ id, title, url, subtitle, icon, size, visible: true });

const block = (id: "message" | "blog" | "website", title: string): LinkSection => ({
  id,
  kind: "block",
  block: id,
  title,
  visible: true,
});

/** What the page shows until she saves her own from the dashboard. */
export const DEFAULT_LINKS_PAGE: LinksPage = {
  version: 1,
  bio: "I build web products end to end, from booking and payments to dashboards. Applied AI student, founder of SLINT Tech.",
  featuredId: "instagram",
  header: { style: "round", photoUrl: "" },
  sections: [
    {
      id: "socials",
      kind: "section",
      title: "Socials",
      visible: true,
      layout: "cards",
      items: [
        item("instagram", "Instagram", PERSON.instagram, "instagram", "@illonaaddae"),
        item("linkedin", "LinkedIn", PERSON.linkedin, "linkedin", "in/illonaaddae"),
        item("youtube", "YouTube", PERSON.youtube, "youtube", "@iam_illona"),
        item("tiktok", "TikTok", PERSON.tiktok, "tiktok", "@illonaaddae"),
        item("github", "GitHub", PERSON.github, "github", "illonaaddae", "half"),
        item("x", "X", PERSON.x, "x", "@illonaaddae", "half"),
      ],
    },
    block("message", "Send me a message"),
    block("blog", "Latest on my blog"),
    block("website", "My website"),
    {
      id: "more",
      kind: "section",
      title: "More",
      visible: true,
      layout: "list",
      items: [
        item("about", "About me", "/about", "user"),
        item("brief", "Write me a brief", "/brief", "pen"),
        item("kind-words", "Kind words", "/kind-words", "quote"),
      ],
    },
  ],
};

// The server's rule: https, mailto or a path on this site. Browsers read "//"
// and "/\" as another site, so neither counts as a path.
const LINK = /^(https:\/\/[^\s]+|mailto:[^\s]+|\/(?![/\\])[^\s]*)$/i;

function isHttps(value: string): boolean {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

/**
 * Whether the server will save `value` as a photo (the header photo, an
 * item's image): an https address with a host. Empty means none, which the
 * caller allows on its own; mailto: and site paths are links, never photos.
 */
export function isHttpsUrl(value: string): boolean {
  return isHttps(value);
}

/** Whether the server will save `url` as a link, for the dashboard's inline errors. */
export function isAllowedLink(url: string): boolean {
  const trimmed = url.trim();
  return LINK.test(trimmed) && (!/^https:/i.test(trimmed) || isHttps(trimmed));
}

function parseHeader(header: Partial<LinkHeader> | null | undefined): LinkHeader {
  const style = header?.style;
  if (style !== "round" && style !== "hero") return { style: "round", photoUrl: "" };
  const photoUrl = header?.photoUrl;
  return { style, photoUrl: typeof photoUrl === "string" && isHttps(photoUrl) ? photoUrl : "" };
}

/** The saved page, or the starting content when there is none that can be read. */
export function parseLinksPage(value: string | null | undefined): LinksPage {
  if (!value) return DEFAULT_LINKS_PAGE;
  try {
    const page = JSON.parse(value) as Partial<LinksPage> | null;
    if (page?.version !== 1 || !Array.isArray(page.sections)) return DEFAULT_LINKS_PAGE;
    return { ...(page as LinksPage), header: parseHeader(page.header) };
  } catch {
    return DEFAULT_LINKS_PAGE;
  }
}

const MAX_ID = 40;

/** An id from `title` that the server accepts and nothing in `taken` uses. */
export function newId(title: string, taken: Set<string>): string {
  const slug = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-+/, "");
  const fit = (length: number) => slug.slice(0, length).replace(/-+$/, "") || "link";
  let id = fit(MAX_ID);
  for (let n = 2; taken.has(id); n++) {
    const suffix = `-${n}`;
    id = fit(MAX_ID - suffix.length) + suffix;
  }
  return id;
}
