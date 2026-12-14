// The Education tab's list logic. No React here.
import type { Education } from "@/types";
import { bySchool, splitField } from "@/redesign/code/about/education";

export type EduStatus = "hidden" | "ongoing" | "done";
export type EduFilter = "" | EduStatus;

/** Hidden wins: the About page leaves a hidden programme out whatever its dates. */
export const statusOf = (e: Education): EduStatus =>
  e.isVisible === false ? "hidden" : e.isOngoing ? "ongoing" : "done";

export const STATUS_LABEL: Record<EduStatus, string> = {
  hidden: "Hidden",
  ongoing: "In progress",
  done: "Completed",
};

/** "Bachelor of Science in Applied Artificial Intelligence", as the page titles it. */
export function programmeTitle(e: Education) {
  const { main } = splitField(e.field);
  const degree = e.degree?.trim() ?? "";
  return main ? `${degree} in ${main}` : degree;
}

/** As the About page lists them: school by school, newest first. */
export const siteOrder = (list: Education[]) => bySchool(list).flatMap((s) => s.programmes);

export const schoolCount = (list: Education[]) =>
  new Set(list.map((e) => e.institution.trim().toLowerCase())).size;

/** A short tag for the badge when the school has no logo. */
export function schoolInitials(e: Education) {
  return (
    e.initials?.trim() ||
    e.institution
      .split(/\s+/)
      .filter((w) => /^[A-Z]/.test(w))
      .map((w) => w[0])
      .join("")
      .slice(0, 4)
  );
}

export const period = (e: Education) => e.period?.trim().replace(/\s+-\s+/g, " – ") ?? "";
