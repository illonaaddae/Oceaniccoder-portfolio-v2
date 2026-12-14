import type { Education } from "@/types";

// The About page's Education list (CodeAbout.tsx), shared with the dashboard's
// Education tab so its preview reads the same.

/** A value worth showing: not empty, not "N/A". */
export const real = (v?: string | null) => {
  const t = v?.trim();
  return t && !/n\/a/i.test(t) ? t : undefined;
};

/** Focus areas from the dashboard description ("Specializing in A, B and C."). */
export function focusAreas(description?: string | null) {
  const d = description?.trim();
  if (!d) return [];
  const m =
    d.match(/focusing on\s+(.+?)(?:,\s*with\b|\.\s*$|$)/i) ||
    d.match(/speciali[sz](?:ing|ed)\s+in\s+(.+?)(?:,\s*(?:with|focusing)\b|\.\s*$|$)/i);
  if (!m) return [];
  return m[1]
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** "B.Sc. Applied AI - 180 ECTS - en" -> field "Applied AI", extras ["180 ECTS"]. */
export function splitField(field?: string | null) {
  const parts = (field ?? "").split(/\s+-\s+/).map((t) => t.trim());
  const main = (parts[0] ?? "").replace(/^(?:B\.?\s?Sc|M\.?\s?Sc|BTech|HND)\.?\s+/i, "");
  const extras = parts.slice(1).filter((t) => t && !/^[a-z]{2}$/i.test(t));
  return { main, extras };
}

export interface School {
  key: string;
  name: string;
  logo?: string;
  initials: string;
  location?: string;
  latest: string;
  programmes: Education[];
}

/** One block per school, newest school first, newest programme first. */
export function bySchool(list: Education[]): School[] {
  const map = new Map<string, School>();
  for (const edu of list) {
    const key = edu.institution.trim().toLowerCase();
    const start = edu.startDate ?? "";
    const school = map.get(key) ?? {
      key,
      name: edu.institution.trim(),
      logo: edu.universityLogo || edu.logo || undefined,
      initials:
        edu.initials ||
        edu.institution
          .split(/\s+/)
          .filter((w) => /^[A-Z]/.test(w))
          .map((w) => w[0])
          .join("")
          .slice(0, 4),
      location: edu.location ?? undefined,
      latest: start,
      programmes: [],
    };
    school.programmes.push(edu);
    if (start > school.latest) school.latest = start;
    map.set(key, school);
  }
  const schools = [...map.values()];
  for (const s of schools) {
    s.programmes.sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""));
  }
  return schools.sort((a, b) => b.latest.localeCompare(a.latest));
}

/** The honours line the page shows, if any. */
export const honoursOf = (edu: Pick<Education, "achievement" | "classHonours">) =>
  real(edu.achievement) ?? real(edu.classHonours === "In Progress" ? "" : edu.classHonours);

/** "4.3/5.0" -> score "4.3", scale "5.0". */
export function gpaOf(gpa?: string | null) {
  const g = real(gpa);
  const [score, scale] = g ? g.split("/").map((t) => t.trim()) : [];
  return { score: real(score), scale: real(scale) };
}
