const SAFE_HREF = /^(https?:|mailto:|#|\/)/i;
const WEB_URL = /^https?:\/\/\S+$/i;

/**
 * The href to render for a Markdown link. The blog editor's link button saved
 * links as `[https://…](url)`, so when the href is unusable but the link text
 * is itself a web address, the text is the link.
 */
export function resolveHref(href: string | undefined, text: string): string | undefined {
  if (href && SAFE_HREF.test(href)) return href;
  const candidate = text.trim();
  return WEB_URL.test(candidate) ? candidate : undefined;
}

/**
 * A short label for a link that stands on its own line: the site, and a title
 * read from the address's slug. Nothing is fetched or guessed beyond the URL.
 */
export function describeSource(url: string): { host: string; title: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsed.protocol)) return null;
  const host = parsed.hostname.replace(/^www\./, "");
  const segments = parsed.pathname
    .split("/")
    .map((s) => decodeURIComponent(s).replace(/\.(html?|php|aspx?)$/i, ""))
    .filter(Boolean);
  const slug = [...segments].reverse().find((s) => /[a-z]/i.test(s) && /[-_]/.test(s));
  if (slug) {
    const words = slug.replace(/[-_]+/g, " ").trim();
    return { host, title: words.charAt(0).toUpperCase() + words.slice(1) };
  }
  const rest = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}`;
  return { host, title: rest || host };
}

/**
 * A link whose visible text is just a web address reads as noise, and screen
 * readers spell it out. Such links get a short action instead ("View on
 * ghana.generation.org"), with the slug's title in the accessible name.
 * Links written with real words return null and are left as they are.
 */
export function bareLink(
  href: string,
  text: string,
): { label: string; accessibleName: string } | null {
  if (!WEB_URL.test(text.trim()) || !/^https?:/i.test(href)) return null;
  const source = describeSource(href);
  if (!source) return null;
  const titled = source.title !== source.host && !source.title.startsWith("/");
  return {
    label: `View on ${source.host}`,
    accessibleName: `View ${titled ? `${source.title} on ` : ""}${source.host} (opens in a new tab)`,
  };
}
