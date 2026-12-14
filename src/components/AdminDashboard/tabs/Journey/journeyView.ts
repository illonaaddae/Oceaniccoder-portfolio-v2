// The Journey tab's list logic. No React here.
import type { Journey } from "@/types";
import { groupCareer } from "@/redesign/code/about/career";

export type RoleStatus = "current" | "past";
export type RoleFilter = "" | RoleStatus;

/** Open-ended, like "Nov 2026 - Present": the About page marks it Now. */
export const statusOf = (j: Journey): RoleStatus =>
  /present|now|current/i.test(j.period ?? "") ? "current" : "past";

export const STATUS_LABEL: Record<RoleStatus, string> = {
  current: "Current",
  past: "Past",
};

/** As the About page lists them: company by company, newest first. */
export const siteOrder = (list: Journey[]) => groupCareer(list).flat();

export const companyCount = (list: Journey[]) =>
  new Set(list.map((j) => j.company.trim().replace(/\s+/g, " ").toLowerCase())).size;

/** "Nov 2025 – Oct 2026", with the page's dash. */
export const periodLabel = (j: Journey) => (j.period ?? "").replace(/\s+[–—-]\s+/g, " – ");

/** A short tag for the badge: each word's first letter, or one word's capitals. */
export function companyInitials(j: Journey) {
  const words = j.company.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1)
    return words
      .map((w) => w[0])
      .join("")
      .slice(0, 3)
      .toUpperCase();
  const word = words[0] ?? "";
  const caps = word.match(/[A-Z]/g) ?? [];
  return (caps.length > 1 ? caps.join("") : word.slice(0, 2)).slice(0, 3).toUpperCase();
}
