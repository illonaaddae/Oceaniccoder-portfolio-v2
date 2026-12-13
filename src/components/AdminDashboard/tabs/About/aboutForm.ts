// The About tab's form: only what the new site reads from it. No React here.
import type { About } from "@/types";

/**
 * The home and About pages read three numbers and the CV link from the About
 * row (src/redesign/aboutLive.ts). The page's words live in the site's code.
 */
export interface AboutForm {
  yearsExperience: string;
  studentsMentored: string;
  techTalks: string;
  resumeUrl: string;
}

export type NumberKey = "yearsExperience" | "studentsMentored" | "techTalks";
export const NUMBER_KEYS: NumberKey[] = ["yearsExperience", "studentsMentored", "techTalks"];

/** oceaniccoder.dev/cv redirects to the CV the CV tab publishes. */
export const PUBLISHED_CV = "/cv";
const PUBLISHED_FILE = "/cv-public/illona-addae-cv.pdf";

/** No link, /cv or the published file itself: the site opens the published CV. */
export const usesPublishedCv = (url: string) => {
  const u = url.trim();
  return !u || u === PUBLISHED_CV || u.endsWith(PUBLISHED_FILE);
};

const num = (n: number | undefined) => (typeof n === "number" && n > 0 ? String(n) : "");

export function toForm(about: About | null): AboutForm {
  return {
    yearsExperience: num(about?.yearsExperience),
    studentsMentored: num(about?.studentsMentored),
    techTalks: num(about?.techTalks),
    resumeUrl: about?.resumeUrl?.trim() ?? "",
  };
}

export const sameForm = (a: AboutForm, b: AboutForm) =>
  NUMBER_KEYS.every((k) => a[k].trim() === b[k].trim()) && a.resumeUrl === b.resumeUrl;

/** A whole number of 1 or more. The site falls back to its own copy for 0. */
export const validCount = (v: string) => /^\d+$/.test(v.trim()) && Number(v) >= 1;

/** What to save: the four fields, nothing else on the row. */
export function toSave(form: AboutForm): Partial<About> {
  return {
    yearsExperience: Number(form.yearsExperience),
    studentsMentored: Number(form.studentsMentored),
    techTalks: Number(form.techTalks),
    resumeUrl: form.resumeUrl.trim() || PUBLISHED_CV,
  };
}
