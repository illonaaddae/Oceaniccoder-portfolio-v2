import type { Journey } from "@/types";
import type { JourneyFormState } from "./types";

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const EMPTY_FORM: JourneyFormState = {
  role: "",
  company: "",
  location: "",
  startMonth: "",
  startYear: "",
  endMonth: "",
  endYear: "",
  isOngoing: false,
  description: "",
  achievements: [],
};

/** "Nov 2025", "2025" or "Nov" as a month and year; either can be missing. */
function parseEnd(text: string) {
  const m = text.trim().match(/^(?:([a-z]{3,9})\.?)?\s*(\d{4})?$/i);
  if (!m) return { month: "", year: "" };
  const i = m[1] ? SHORT.findIndex((s) => s.toLowerCase() === m[1].slice(0, 3).toLowerCase()) : -1;
  return { month: i >= 0 ? String(i + 1).padStart(2, "0") : "", year: m[2] ?? "" };
}

/** A stored period ("Nov 2025 - Oct 2026", "2025 - Present", "Jan - Mar 2024") as fields. */
export function parsePeriod(period: string) {
  const [from = "", to = ""] = period.split(/\s+[–—-]\s+|\s*[–—]\s*/);
  const isOngoing = /present|now|current/i.test(to || from);
  const start = parseEnd(from);
  const end = isOngoing ? { month: "", year: "" } : parseEnd(to);
  // "Jan - Mar 2024": the start takes the end's year.
  if (!start.year && end.year) start.year = end.year;
  return {
    startMonth: start.month,
    startYear: start.year,
    endMonth: end.month,
    endYear: end.year,
    isOngoing,
  };
}

const end = (month: string, year: string) =>
  year ? (month ? `${SHORT[Number(month) - 1]} ${year}` : year) : "";

/**
 * The period as the About page reads it. Both ends always carry their year,
 * so the page can sort it: "Nov 2025 - Oct 2026", "2025 - Present", "Mar 2024".
 */
export function formatPeriod(f: JourneyFormState) {
  const from = end(f.startMonth, f.startYear);
  if (!from) return "";
  if (f.isOngoing) return `${from} - Present`;
  const to = end(f.endMonth, f.endYear);
  return !to || to === from ? from : `${from} - ${to}`;
}

export function toForm(j?: Journey | null): JourneyFormState {
  if (!j) return { ...EMPTY_FORM, achievements: [] };
  return {
    role: j.role ?? "",
    company: j.company ?? "",
    location: j.location ?? "",
    ...parsePeriod(j.period ?? ""),
    description: j.description ?? "",
    achievements: (j.achievements ?? []).filter(Boolean),
  };
}

/**
 * What Save sends. The fields this drawer doesn't show (colour, order) are
 * left out, so an edit keeps them. A period the fields can't read stays as it was.
 */
export function toSave(f: JourneyFormState, before?: Journey | null): Omit<Journey, "$id"> {
  return {
    role: f.role.trim(),
    company: f.company.trim(),
    location: f.location.trim(),
    period: formatPeriod(f) || before?.period || "",
    description: f.description.trim(),
    achievements: f.achievements.map((a) => a.trim()).filter(Boolean),
  };
}
