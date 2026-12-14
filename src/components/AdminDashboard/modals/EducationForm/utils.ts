import type { Education } from "@/types";
import { gpaOf, real } from "@/redesign/code/about/education";
import { classHonoursOptions } from "./constants";
import type { EducationFormState } from "./types";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "Jan 2023 – Sep 2025", "Nov 2025 – Present", "May – Aug 2025". */
export const formatPeriod = (startDate: string, endDate: string, isOngoing: boolean): string => {
  if (!startDate) return "";
  const [sy, sm] = startDate.split("-").map(Number);
  const at = (y: number, m: number) => `${SHORT_MONTHS[m - 1]} ${y}`;
  if (isOngoing) return `${at(sy, sm)} – Present`;
  if (!endDate) return at(sy, sm);
  const [ey, em] = endDate.split("-").map(Number);
  if (sy === ey && sm === em) return at(sy, sm);
  if (sy === ey) return `${SHORT_MONTHS[sm - 1]} – ${SHORT_MONTHS[em - 1]} ${ey}`;
  return `${at(sy, sm)} – ${at(ey, em)}`;
};

/** "2023-01-01" -> month "01", year "2023". */
export const parseDateString = (dateStr: string | undefined): { month: string; year: string } => {
  const m = dateStr?.match(/^(\d{4})-(\d{2})/);
  return m ? { year: m[1], month: m[2] } : { month: "", year: "" };
};

export const EMPTY_FORM: EducationFormState = {
  institution: "",
  location: "",
  universityLogo: "",
  initials: "",
  degree: "",
  field: "",
  startMonth: "",
  startYear: "",
  endMonth: "",
  endYear: "",
  isOngoing: false,
  honours: "",
  gpaScore: "",
  gpaScale: "5.0",
  description: "",
  isVisible: true,
};

/** The honours a row shows: its classHonours, or the option its achievement line names. */
function honoursValue(e: Education) {
  const c = e.classHonours?.trim() ?? "";
  if (c) return c;
  const a = real(e.achievement);
  return classHonoursOptions.find((o) => o.value && (o.label === a || o.value === a))?.value ?? "";
}

export function toForm(e: Education | null | undefined): EducationFormState {
  if (!e) return EMPTY_FORM;
  const start = parseDateString(e.startDate);
  const end = parseDateString(e.endDate);
  const { score, scale } = gpaOf(e.gpa);
  // "N/A/5.0" still names its scale.
  const rawScale = e.gpa?.match(/\/\s*(\d+(?:\.\d+)?)\s*$/)?.[1];
  return {
    institution: e.institution?.trim() ?? "",
    location: e.location ?? "",
    universityLogo: e.universityLogo || e.logo || "",
    initials: e.initials ?? "",
    degree: e.degree?.trim() ?? "",
    field: e.field ?? "",
    startMonth: start.month,
    startYear: start.year,
    endMonth: end.month,
    endYear: end.year,
    isOngoing: !!e.isOngoing,
    honours: honoursValue(e),
    gpaScore: score ?? "",
    gpaScale: scale ?? rawScale ?? "5.0",
    description: e.description ?? "",
    isVisible: e.isVisible !== false,
  };
}

/** Honours the page leaves out: still studying, waiting, or none. */
const NO_LINE = new Set(["", "In Progress", "Pending", "N/A"]);

/**
 * The row to save. The About page shows `achievement` before `classHonours`,
 * so a changed honours writes both; an unchanged one leaves `achievement`
 * as it was (it may hold her own wording).
 */
export function toSave(
  form: EducationFormState,
  before?: Education | null,
): Omit<Education, "$id"> {
  const day = (y: string, m: string) => (y ? `${y}-${m || "01"}-01` : "");
  const startDate = day(form.startYear, form.startMonth);
  const endDate = form.isOngoing ? "" : day(form.endYear, form.endMonth);
  const honoursChanged = !before || form.honours !== toForm(before).honours;
  const label = classHonoursOptions.find((o) => o.value === form.honours)?.label ?? form.honours;
  const score = form.gpaScore.trim();
  return {
    institution: form.institution.trim(),
    location: form.location.trim(),
    universityLogo: form.universityLogo,
    initials: form.initials.trim(),
    degree: form.degree.trim(),
    field: form.field.trim(),
    startDate,
    endDate,
    isOngoing: form.isOngoing,
    period: formatPeriod(startDate, endDate, form.isOngoing) || before?.period || "",
    classHonours: form.honours,
    ...(honoursChanged ? { achievement: NO_LINE.has(form.honours) ? "" : label } : {}),
    gpa: score ? `${score}/${form.gpaScale.trim() || "5.0"}` : "",
    description: form.description.trim(),
    isVisible: form.isVisible,
  };
}
