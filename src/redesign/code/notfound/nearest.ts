/**
 * Finds the real pages closest to an address that doesn't exist, so the 404
 * can say "did you mean" with the site's own projects and posts.
 */

import { SITE } from "../../base";

export type PlaceKind = "Page" | "Project" | "Post";

export interface Place {
  to: string;
  label: string;
  kind: PlaceKind;
  /** Words to match against: slug, title. */
  keys: string[];
}

export interface Ranked {
  place: Place;
  /** 0 (nothing alike) to 1 (same). */
  score: number;
}

/** The part of the address after the site base, decoded, without edge slashes. */
export function requestedPath(pathname: string): string {
  let rest = SITE && pathname.startsWith(SITE) ? pathname.slice(SITE.length) : pathname;
  rest = rest.replace(/^\/+|\/+$/g, "");
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = row;
  }
  return prev[b.length];
}

/** Best-of letter closeness and shared words, both 0..1. */
export function similarity(query: string, key: string): number {
  const q = words(query);
  const k = words(key);
  if (!q.length || !k.length) return 0;
  const a = q.join("");
  const b = k.join("");
  const letters = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  // Each query word counts by how close it gets to any word in the key.
  const perWord =
    q.reduce((sum, w) => {
      const best = Math.max(...k.map((x) => 1 - editDistance(w, x) / Math.max(w.length, x.length)));
      return sum + (best >= 0.6 ? best : 0);
    }, 0) / q.length;
  return Math.max(letters, perWord);
}

/** Below this, letter overlap between long names is mostly chance. */
const MATCH = 0.45;

const SECTION: Record<string, PlaceKind> = { blog: "Post", projects: "Project", work: "Project" };

/** The places closest to `path`, best first. Main pages fill in when little matches. */
export function rankPlaces(path: string, places: Place[], limit = 5): Ranked[] {
  const parts = path.split("/").filter(Boolean);
  const section = parts.length > 1 ? SECTION[parts[0].toLowerCase()] : undefined;
  const query = section ? parts.slice(1).join(" ") : parts.join(" ");

  const scored = places.map((place) => ({
    place,
    score: query ? Math.max(...place.keys.map((k) => similarity(query, k))) : 0,
  }));

  // A match has to earn its place on its own score; the section only breaks
  // ties, so /projects/<anything> can't promote an unrelated project.
  const boost = (r: Ranked) => (section && r.place.kind === section ? 0.15 : 0);
  const strong = scored
    .filter((r) => r.score >= MATCH)
    .sort((a, b) => b.score + boost(b) - (a.score + boost(a)));

  // Nothing in the section matched: its own index page is the best next step.
  const home = section ? parts[0].toLowerCase() : "";
  const sectionPage = scored.find(
    (r) => r.place.kind === "Page" && r.place.keys.includes(home) && !strong.includes(r),
  );
  const lead = section && !strong.some((r) => r.place.kind === section) ? sectionPage : undefined;

  const pages = scored.filter((r) => r.place.kind === "Page" && r !== lead && !strong.includes(r));
  return [...(lead ? [lead] : []), ...strong, ...pages].slice(0, limit);
}
