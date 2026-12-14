import { useEffect, useState } from "react";
import { COLLECTIONS } from "@/services/api/collections";
import { getJson } from "@/services/api/dataApi";
import type { About, Education, Journey } from "@/types";
import snapshot from "./aboutSnapshot.json";
import { aboutTextFrom, defaultAboutText, type AboutText } from "./aboutText";
import { PERSON } from "./data";

/**
 * The About page's data from the admin dashboard: the About tab (stats, CV
 * link, words), Career Journey and Education. aboutSnapshot.json and the defaults
 * below are copies taken on 2026-12-11, so the page renders straight away and
 * in local dev, where /api isn't served. The two AmaliTech rows follow her
 * published CV, which is newer than the Career Journey tab. On the live site
 * the dashboard's current rows replace them, so that tab needs the same edit.
 */
export interface AboutLive {
  studentsMentored: number;
  techTalks: number;
  yearsExperience: number;
  resumeUrl: string;
  /** The About page's photo: the dashboard's, else the site's own. */
  photo: string;
  /** The page's words, the dashboard's where it has them (aboutText.ts). */
  text: AboutText;
  career: Journey[];
  education: Education[];
}

const byOrder = (a: Journey, b: Journey) => (a.order ?? 99) - (b.order ?? 99);
/** Newest school first. */
const byStart = (a: Education, b: Education) =>
  (b.startDate ?? "").localeCompare(a.startDate ?? "");
const visible = (list: Education[]) => list.filter((e) => e.isVisible !== false).sort(byStart);

/** The CV the dashboard's CV tab publishes. "/cv" redirects here on the live
 *  site (public/staticwebapp.config.json), but the dev server has no such
 *  route, so the redesign links to the PDF itself. */
const PUBLISHED_CV =
  "https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf";
const cvLink = (url?: string) => {
  const u = url?.trim();
  return !u || u === "/cv" ? PUBLISHED_CV : u;
};

const SNAPSHOT: AboutLive = {
  studentsMentored: 20,
  techTalks: 2,
  yearsExperience: 3,
  resumeUrl: PUBLISHED_CV,
  photo: PERSON.photos.headshot,
  text: defaultAboutText(20),
  career: [...(snapshot.journey as Journey[])].sort(byOrder),
  education: visible(snapshot.education as Education[]),
};

const pick = (n: unknown, fallback: number) => (typeof n === "number" && n > 0 ? n : fallback);

const read = <T>(c: string) =>
  getJson<{ documents: T[] }>(`/api/data/${c}`).then((r) => r.documents);

/** The dashboard's rows laid over `prev`; a read that failed or came back empty keeps prev's. */
function merge(
  prev: AboutLive,
  [about, journey, education]: [
    PromiseSettledResult<About[]>,
    PromiseSettledResult<Journey[]>,
    PromiseSettledResult<Education[]>,
  ],
): AboutLive {
  const next = { ...prev };
  const row = about.status === "fulfilled" ? about.value[0] : undefined;
  if (row) {
    next.studentsMentored = pick(row.studentsMentored, prev.studentsMentored);
    next.techTalks = pick(row.techTalks, prev.techTalks);
    next.yearsExperience = pick(row.yearsExperience, prev.yearsExperience);
    next.resumeUrl = cvLink(row.resumeUrl);
    next.photo = row.aboutPhoto?.trim() || PERSON.photos.headshot;
    next.text = aboutTextFrom(row as unknown as Record<string, unknown>, next.studentsMentored);
  }
  if (journey.status === "fulfilled" && journey.value.length) {
    next.career = [...journey.value].sort(byOrder);
  }
  if (education.status === "fulfilled" && education.value.length) {
    next.education = visible(education.value);
  }
  return next;
}

// One round of reads per page load, shared by Home and About, like
// projectsLive's rows. `latest` lets a page opened later start from the
// dashboard's answer instead of flashing the snapshot.
let latest: AboutLive = SNAPSHOT;
let pending: Promise<AboutLive> | null = null;
function loadAbout(): Promise<AboutLive> {
  pending ??= Promise.allSettled([
    read<About>(COLLECTIONS.ABOUT),
    read<Journey>(COLLECTIONS.JOURNEY),
    read<Education>(COLLECTIONS.EDUCATION),
  ]).then((results) => {
    // Local dev has no /api, or a read failed: the next page tries again.
    if (results.some((r) => r.status === "rejected")) pending = null;
    latest = merge(latest, results);
    return latest;
  });
  return pending;
}

export function useAboutLive(): AboutLive {
  const [live, setLive] = useState<AboutLive>(() => latest);

  useEffect(() => {
    let alive = true;
    loadAbout().then((next) => {
      if (alive) setLive(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  return live;
}
