// The About tab's form: only what the new site reads from it. No React here.
import type { About } from "@/types";
import {
  ABOUT_TEXT_FIELDS,
  aboutTextFrom,
  defaultAboutText,
  defaultBio,
} from "@/redesign/aboutText";

/**
 * The home and About pages read three numbers, the CV link and the About
 * page's words from the About row (src/redesign/aboutLive.ts, aboutText.ts).
 */
export interface AboutForm {
  yearsExperience: string;
  studentsMentored: string;
  techTalks: string;
  resumeUrl: string;
  summary: string;
  /** Paragraphs, a blank line between each. */
  story: string;
  signOff: string;
  basedIn: string;
  bio: string;
  /** The About page's photo; empty keeps the site's own. */
  photo: string;
}

export type NumberKey = "yearsExperience" | "studentsMentored" | "techTalks";
export const NUMBER_KEYS: NumberKey[] = ["yearsExperience", "studentsMentored", "techTalks"];

export type TextKey = "summary" | "story" | "signOff" | "basedIn" | "bio";
export const TEXT_KEYS: TextKey[] = ["bio", "summary", "story", "signOff", "basedIn"];

/** oceaniccoder.dev/cv redirects to the CV the CV tab publishes. */
export const PUBLISHED_CV = "/cv";
const PUBLISHED_FILE = "/cv-public/illona-addae-cv.pdf";

/** No link, /cv or the published file itself: the site opens the published CV. */
export const usesPublishedCv = (url: string) => {
  const u = url.trim();
  return !u || u === PUBLISHED_CV || u.endsWith(PUBLISHED_FILE);
};

/** The number the site shows when the row has none (aboutLive's snapshot). */
const SITE_MENTORED = 20;

const num = (n: number | undefined) => (typeof n === "number" && n > 0 ? String(n) : "");

export function toForm(about: About | null): AboutForm {
  const mentored =
    about?.studentsMentored && about.studentsMentored > 0 ? about.studentsMentored : SITE_MENTORED;
  const text = aboutTextFrom(about as unknown as Record<string, unknown> | undefined, mentored);
  return {
    yearsExperience: num(about?.yearsExperience),
    studentsMentored: num(about?.studentsMentored),
    techTalks: num(about?.techTalks),
    resumeUrl: about?.resumeUrl?.trim() ?? "",
    summary: text.summary,
    story: text.story.join("\n\n"),
    signOff: text.signOff,
    basedIn: text.basedIn,
    bio: text.bio,
    photo: about?.aboutPhoto?.trim() ?? "",
  };
}

const KEYS = [...NUMBER_KEYS, "resumeUrl", "photo", ...TEXT_KEYS] as const;
export const sameForm = (a: AboutForm, b: AboutForm) =>
  KEYS.every((k) => a[k].trim() === b[k].trim());

/** A whole number of 1 or more. The site falls back to its own copy for 0. */
export const validCount = (v: string) => /^\d+$/.test(v.trim()) && Number(v) >= 1;

/**
 * A new students-mentored number: a bio still in the site's own words
 * follows it, as the site's does.
 */
export function followNumber(form: AboutForm, next: string): AboutForm {
  const was = Number(form.studentsMentored) || SITE_MENTORED;
  const now = validCount(next) ? Number(next) : was;
  const bio = form.bio.trim() === defaultBio(was) ? defaultBio(now) : form.bio;
  return { ...form, studentsMentored: next, bio };
}

/**
 * What to save: these fields, nothing else on the row. Words left as the
 * site's own are saved empty, so the site keeps them (and its bio keeps
 * following the number).
 */
export function toSave(form: AboutForm): Partial<About> {
  const mentored = Number(form.studentsMentored);
  const d = defaultAboutText(mentored);
  const own = (v: string, original: string) => (v.trim() === original ? "" : v.trim());
  const f = ABOUT_TEXT_FIELDS;
  return {
    yearsExperience: Number(form.yearsExperience),
    studentsMentored: mentored,
    techTalks: Number(form.techTalks),
    resumeUrl: form.resumeUrl.trim() || PUBLISHED_CV,
    aboutPhoto: form.photo.trim(),
    [f.summary]: own(form.summary, d.summary),
    [f.story]: own(form.story, d.story.join("\n\n")),
    [f.signOff]: own(form.signOff, d.signOff),
    [f.basedIn]: own(form.basedIn, d.basedIn),
    [f.bio]: own(form.bio, d.bio),
  };
}
