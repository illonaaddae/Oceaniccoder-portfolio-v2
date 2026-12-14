// The Skills tab's list logic: groups, search and sorting. No React here.
import type { Skill } from "@/types";
import { CATEGORY_ORDER } from "@/utils/data/skillsTransformer";
import { MIN_SHOWN, usedIn } from "@/redesign/code/home/skillsData";
import { PROJECTS } from "@/redesign/data";

/**
 * The site never shows a skill's stored number. It uses it only to leave out
 * what she hasn't really used: a skill shows when rated MIN_SHOWN or more, or
 * when one of her shipped projects is built with it (skillsData.ts). The
 * dashboard says which, in words.
 */
export interface SiteStatus {
  shown: boolean;
  /** Shipped projects built with it: these keep it on the site whatever it's set to. */
  usedIn: string[];
}

export function siteStatus(s: Pick<Skill, "name" | "category" | "percentage">): SiteStatus {
  const projects = usedIn(s.name ?? "", PROJECTS).map((p) => p.name);
  const rated = (s.percentage ?? 0) >= MIN_SHOWN;
  return { shown: !!s.category?.trim() && (rated || projects.length > 0), usedIn: projects };
}

/** Switching "show on the site" on or off, in the number the site reads. */
export const SHOW_VALUE = 80;
export const HIDE_VALUE = 0;
export const isSetToShow = (percentage: number) => percentage >= MIN_SHOWN;

export const OTHER = "Other";
export const ALL = "";

export const groupOf = (s: Skill) => s.category?.trim() || OTHER;

/** Known groups in the site's order, then the rest A to Z. */
export function orderGroups(groups: string[]): string[] {
  return [...groups].sort((a, b) => {
    const ai = CATEGORY_ORDER.indexOf(a);
    const bi = CATEGORY_ORDER.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
}

/** As the site lists them: group by group, in the order the site ranks them. */
export function siteOrder(skills: Skill[]): Skill[] {
  const groups = orderGroups([...new Set(skills.map(groupOf))]);
  return [...skills].sort(
    (a, b) =>
      groups.indexOf(groupOf(a)) - groups.indexOf(groupOf(b)) ||
      b.percentage - a.percentage ||
      a.name.localeCompare(b.name),
  );
}

export function matchesSearch(s: Skill, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [s.name, s.category].some((v) => v?.toLowerCase().includes(q));
}

export type SortKey = "name" | "status";

export function compareSkills(a: Skill, b: Skill, key: SortKey): number {
  const byName = a.name.localeCompare(b.name);
  if (key === "name") return byName;
  // Shown first when ascending.
  return Number(siteStatus(b).shown) - Number(siteStatus(a).shown) || byName;
}
