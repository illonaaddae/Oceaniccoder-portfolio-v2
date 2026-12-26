/**
 * What search results and link previews say about each page. Every
 * description is the page's own words (cutover/draft/seo.json, Illona
 * 2026-12-11); her job title comes from PERSON.role, so it changes in one place.
 */
import { PERSON } from "./data";
import { DEFAULT_LINKS_PAGE } from "./links/model";

export const SITE_URL = "https://oceaniccoder.dev";
/** The 1200 × 630 share card in public/. */
export const SHARE_IMAGE = `${SITE_URL}/og-image.png`;
const SUFFIX = ` · ${PERSON.name}`;

export interface PageSeo {
  title: string;
  description: string;
  /** The page's address on the site, from "/". */
  path: string;
  /** An absolute image address; the share card when left out. */
  image?: string;
}

const page = (name: string, path: string, description: string): PageSeo => ({
  title: `${name}${SUFFIX}`,
  path,
  description,
});

export const PAGES = {
  home: {
    title: `${PERSON.name}, ${PERSON.role.toLowerCase()} in ${PERSON.city}`,
    path: "/",
    // The home hero's lede.
    description: `${PERSON.role} at ${PERSON.facts.employer} and ${PERSON.facts.study}. I care about the whole product: how it feels, how it holds up, and what it changes for the person using it.`,
  },
  projects: page(
    "Projects",
    "/projects",
    "Client projects first: West Africa Wander, Craigtec Engineering and Witty's Bite, each with the full story of how it was made. Then my personal projects.",
  ),
  about: page(
    "About",
    "/about",
    "Software and AI engineer in Accra, Ghana. Founder of SLINT Tech, and a mentor to the next generation of African innovators.",
  ),
  blog: page(
    "Writing",
    "/blog",
    "Notes from building software. Writing by Illona Addae: engineering decisions, useful details, and lessons from work in progress.",
  ),
  book: page(
    "Book a call",
    "/book",
    "Book a call with Illona Addae. Choose a time that works for you, on Google Meet or Zoom. The available times are shown in your timezone.",
  ),
  hello: page(
    "Say hello",
    "/hello",
    "Say hello. Hiring for an engineering team, exploring a collaboration, or inviting me to speak or mentor. I reply within 24 hours.",
  ),
  brief: page(
    "Start a project",
    "/brief",
    "What are we building? Tell me about the project you want built and get a reply within 24 hours.",
  ),
  kindWords: page(
    "Kind words",
    "/kind-words",
    "Worked with me, studied with me, or built something together? I'd love to hear how it went, in your own words. A few sentences is plenty.",
  ),
  privacy: page(
    "Privacy",
    "/privacy",
    "What oceaniccoder.dev collects, why, who processes it, how long it is kept and how to ask for a copy or deletion. No tracking or advertising cookies.",
  ),
  links: {
    title: `${PERSON.name} · Links`,
    path: "/links",
    // Her bio on the page; the page swaps in the saved one when it loads.
    description: DEFAULT_LINKS_PAGE.bio,
  },
  maintenanceTerms: page(
    "Maintenance plan terms",
    "/maintenance-terms",
    "How OceanicCoder maintenance plans are billed: monthly or yearly, by card or invoice, what happens if a payment is missed, and how to cancel.",
  ),
} satisfies Record<string, PageSeo>;

/** The three hand-made case studies: their own words and screenshot. */
export const CASES: Record<string, { description: string; image: string }> = {
  "west-africa-wander": {
    description:
      "Booking and staged payments for a travel company in Ghana: a deposit to hold the place, instalments, then the balance, by mobile money, card, Apple Pay or bank.",
    image: `${SITE_URL}/redesign/waw-desktop-light.webp`,
  },
  "craigtec-engineering": {
    description:
      "A website and business dashboard for an electrical and security firm in Kumasi, with call booking and quotes that clients abroad can open and pay online.",
    image: `${SITE_URL}/redesign/craigtec-desktop-light.webp`,
  },
  "wittys-bite": {
    description:
      "Office lunch ordering for one cook in Accra. Before it, a daily office lunch service ran on WhatsApp messages and a notebook, and orders were copied by hand.",
    image: `${SITE_URL}/redesign/wittys-jollof.webp`,
  },
};

/**
 * A post's or case study's title: "<name> · Illona Addae", or the name alone
 * when that would pass 60 characters.
 */
export function pageTitle(name: string): string {
  const full = `${name}${SUFFIX}`;
  return full.length > 60 ? name : full;
}

/** An image address search engines can fetch: site paths gain the domain. */
export function absoluteImage(src: string | undefined): string {
  if (src && /^https:\/\//i.test(src)) return src;
  if (src && src.startsWith("/") && !src.startsWith("//")) return `${SITE_URL}${src}`;
  return SHARE_IMAGE;
}

/**
 * Home's schema.org Person, as JSON for a script tag: only what the site
 * already says (name, title, portrait, profile links). "<" is escaped so the
 * text can't end the script early.
 */
export function personJsonLd(): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: PERSON.name,
    jobTitle: PERSON.role,
    url: `${SITE_URL}/`,
    image: PERSON.photos.headshot,
    sameAs: [PERSON.github, PERSON.linkedin, PERSON.x, PERSON.instagram],
  }).replace(/</g, "\\u003c");
}

/**
 * A post's excerpt as a search description: markdown marks and line breaks
 * out, and cut at a word with "…" past 160 characters.
 */
export function plainDescription(text: string): string {
  const plain = text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^ {0,3}(#{1,6}|>) ?/gm, "")
    .replace(/[*`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 160) return plain;
  const cut = plain.slice(0, 159);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,.;:]+$/, "")}…`;
}
