// The Certifications tab's list logic: filters, search and sorting. No React here.
import type { Certification } from "@/types";

/** The year sits at the end of a "Month YYYY" or bare "YYYY" date string. */
export function certYear(date?: string): string {
  const match = date?.trim().match(/(\d{4})$/);
  return match ? match[1] : "";
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/**
 * When it was earned, as a number that sorts: 202605 for "May 2026". A bare
 * year counts as its start, so "2025" sorts before "May 2025". 0 when unknown.
 */
export function earnedKey(date?: string): number {
  const year = Number(certYear(date));
  if (!year) return 0;
  const month = MONTHS.indexOf(date!.trim().split(/\s+/)[0].toLowerCase()) + 1;
  return year * 100 + month;
}

/** "May 2026", or the year alone when that's all there is. */
export function earnedLabel(date?: string): string {
  const year = certYear(date);
  if (!year) return date?.trim() || "";
  const word = date!.trim().split(/\s+/)[0];
  const m = MONTHS.indexOf(word.toLowerCase());
  return m === -1 ? year : `${MONTHS[m][0].toUpperCase()}${MONTHS[m].slice(1, 3)} ${year}`;
}

export const ALL = "";

/** The type pills: every type in use, most used first. */
export function typesInUse(certs: Certification[]): string[] {
  const n = new Map<string, number>();
  for (const c of certs) {
    const t = c.certificationType?.trim();
    if (t) n.set(t, (n.get(t) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

export function matchesSearch(c: Certification, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    c.title,
    c.issuer,
    c.platform,
    c.certificationType,
    c.credential,
    c.date,
    ...(c.skills ?? []),
  ].some((v) => v?.toLowerCase().includes(q));
}

export type SortKey = "title" | "earned";

export function compareCerts(a: Certification, b: Certification, key: SortKey): number {
  const byTitle = a.title.localeCompare(b.title);
  if (key === "title") return byTitle;
  return earnedKey(a.date) - earnedKey(b.date) || byTitle;
}
