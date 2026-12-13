// The Skills tab's list logic: groups, search and sorting. No React here.
import type { Skill } from "@/types";
import { CATEGORY_ORDER } from "@/utils/data/skillsTransformer";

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

/** As the About page lists them: group by group, strongest first in each. */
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

export type SortKey = "name" | "level";

export function compareSkills(a: Skill, b: Skill, key: SortKey): number {
  const byName = a.name.localeCompare(b.name);
  if (key === "name") return byName;
  return a.percentage - b.percentage || byName;
}
