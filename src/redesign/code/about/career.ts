import type { Journey } from "@/types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** One end of a period ("Nov 2025", "2025", "Present") as a month count.
 *  A bare year starts in January and ends in December. */
function point(text: string, edge: "start" | "end"): number {
  if (/present|now|current/i.test(text)) return Number.POSITIVE_INFINITY;
  const match = text.match(/(?:([a-z]{3,9})\.?\s+)?(\d{4})/i);
  if (!match) return edge === "start" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
  const year = Number(match[2]);
  const month = match[1] ? MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) : -1;
  return year * 12 + (month >= 0 ? month : edge === "start" ? 0 : 11);
}

/** "Nov 2025 - Oct 2026" as month counts; "Present" is open-ended. */
export function periodRange(period: string): { start: number; end: number } {
  const [from = "", to = from] = period.split(/\s+[–—-]\s+/);
  return { start: point(from, "start"), end: point(to, "end") };
}

const companyKey = (company: string) => company.trim().replace(/\s+/g, " ").toLowerCase();

/** Newest first: the later end, then the later start, then the dashboard Order. */
function newestFirst(a: Journey, b: Journey): number {
  const ra = periodRange(a.period);
  const rb = periodRange(b.period);
  if (ra.end !== rb.end) return rb.end > ra.end ? 1 : -1;
  if (ra.start !== rb.start) return rb.start > ra.start ? 1 : -1;
  return (a.order ?? 99) - (b.order ?? 99);
}

/**
 * Roles grouped by company, newest role first inside each company and
 * companies ordered by their newest role. A role added later at the same
 * company joins its group even if it has no Order or sits elsewhere in the list.
 */
export function groupCareer(list: readonly Journey[]): Journey[][] {
  const groups = new Map<string, Journey[]>();
  for (const job of [...list].sort(newestFirst)) {
    const key = companyKey(job.company);
    const group = groups.get(key);
    if (group) group.push(job);
    else groups.set(key, [job]);
  }
  return [...groups.values()];
}
