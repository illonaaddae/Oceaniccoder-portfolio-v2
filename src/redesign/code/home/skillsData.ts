/**
 * Skills from the dashboard's Skills tab, shaped for the home page rail.
 *
 * The dashboard stores a self-rated percentage for each skill. The page never
 * shows those numbers (a recruiter can't check them). It uses them only to
 * leave out what she hasn't really used: a skill shows when it's rated
 * MIN_SHOWN or more, or when one of her shipped projects is built with it.
 */
export interface SkillRow {
  name: string;
  category?: string;
  percentage?: number;
  icon?: string;
}

export interface ProjectRef {
  slug: string;
  name: string;
  stack: string[];
}

export interface ShownSkill {
  name: string;
  icon?: string;
  usedIn: ProjectRef[];
}

export interface SkillGroup {
  category: string;
  label: string;
  skills: ShownSkill[];
}

export const MIN_SHOWN = 50;

const SHORT: Record<string, string> = {
  "Frontend Development": "Frontend",
  "Backend Development": "Backend",
  "Mobile Development": "Mobile",
  "Leadership & Soft Skills": "Leadership",
};
export const shortCategory = (category: string) => SHORT[category] ?? category;

/** Other names a project's stack may use for the same skill. */
const ALIASES: Record<string, string[]> = {
  postgresql: ["postgres"],
};

const norm = (s: string) => s.trim().toLowerCase();

export function usedIn<P extends ProjectRef>(skill: string, projects: P[]): P[] {
  const key = norm(skill);
  const names = [key, ...(ALIASES[key] ?? [])];
  return projects.filter((p) => p.stack.some((s) => names.includes(norm(s))));
}

export function groupSkills(rows: SkillRow[], projects: ProjectRef[]): SkillGroup[] {
  const seen = new Set<string>();
  const order: string[] = [];
  const byCategory = new Map<string, Array<ShownSkill & { rank: number }>>();

  for (const row of rows) {
    const name = row.name?.trim();
    const category = row.category?.trim();
    if (!name || !category) continue;
    if (seen.has(norm(name))) continue;
    seen.add(norm(name));

    if (!byCategory.has(category)) {
      byCategory.set(category, []);
      order.push(category);
    }
    const projectsUsing = usedIn(name, projects);
    const rank = typeof row.percentage === "number" ? row.percentage : 0;
    if (rank < MIN_SHOWN && projectsUsing.length === 0) continue;
    byCategory.get(category)!.push({ name, icon: row.icon, usedIn: projectsUsing, rank });
  }

  return order
    .map((category) => ({
      category,
      label: shortCategory(category),
      skills: byCategory
        .get(category)!
        .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name))
        .map(({ name, icon, usedIn: u }) => ({ name, icon, usedIn: u })),
    }))
    .filter((g) => g.skills.length > 0);
}
