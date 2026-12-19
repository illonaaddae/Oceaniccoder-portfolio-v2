import type { ProjectInquiry } from "../../types";
import { FEATURES_BY_TYPE } from "./options";

/** What the brief page holds while the visitor fills it in. */
export interface BriefForm {
  name: string;
  email: string;
  phone: string;
  preferredContact: string;
  projectType: string;
  otherProjectType: string;
  description: string;
  features: string[];
  timeline: string;
  budgetRange: string;
  notes: string;
  hasLogo: boolean | null;
  needsDomain: boolean | null;
  domainExtension: string;
  needsHosting: boolean | null;
}

export const INITIAL_BRIEF: BriefForm = {
  name: "",
  email: "",
  phone: "",
  preferredContact: "Email",
  projectType: "",
  otherProjectType: "",
  description: "",
  features: [],
  timeline: "",
  budgetRange: "",
  notes: "",
  hasLogo: null,
  needsDomain: null,
  domainExtension: "",
  needsHosting: null,
};

export const MIN_DESCRIPTION = 20;

export type BriefField =
  | "projectType"
  | "otherProjectType"
  | "description"
  | "domainExtension"
  | "name"
  | "email"
  | "phone"
  | "consent";

export type BriefErrors = Partial<Record<BriefField, string>>;

/** Page order, so the first error found is the first one on screen. */
const FIELD_ORDER: BriefField[] = [
  "projectType",
  "otherProjectType",
  "description",
  "domainExtension",
  "name",
  "email",
  "phone",
  "consent",
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateBrief(form: BriefForm, consent: boolean): BriefErrors {
  const e: BriefErrors = {};
  if (!form.projectType) e.projectType = "Pick the kind of project.";
  if (form.projectType === "Other" && !form.otherProjectType.trim())
    e.otherProjectType = "Say what kind of project it is.";
  if (form.description.trim().length < MIN_DESCRIPTION)
    e.description = `Describe the project in at least ${MIN_DESCRIPTION} characters.`;
  if (form.needsDomain === true && !form.domainExtension)
    e.domainExtension = "Pick a domain extension.";
  if (!form.name.trim()) e.name = "Enter your name.";
  if (!EMAIL.test(form.email.trim())) e.email = "Enter an email address like name@example.com.";
  if (form.preferredContact !== "Email" && !form.phone.trim())
    e.phone = `Add a number so I can reach you on ${form.preferredContact}.`;
  if (!consent) e.consent = "Tick the box to send your brief.";
  return e;
}

export function firstInvalid(errors: BriefErrors): BriefField | null {
  return FIELD_ORDER.find((f) => errors[f]) ?? null;
}

export function featuresFor(projectType: string): readonly string[] {
  return FEATURES_BY_TYPE[projectType] ?? FEATURES_BY_TYPE.Other;
}

export function resolvedType(form: BriefForm): string {
  return form.projectType === "Other" && form.otherProjectType.trim()
    ? form.otherProjectType.trim()
    : form.projectType;
}

type NewInquiry = Omit<ProjectInquiry, "$id" | "$createdAt" | "$updatedAt">;

/**
 * The row sent to /api/submit. Same shape as the live inquiry form, so the
 * dashboard, quotes and emails read it the same way. Unanswered yes/no extras
 * are left out rather than sent as false.
 */
export function buildInquiry(form: BriefForm): NewInquiry {
  const allowed = featuresFor(form.projectType);
  return {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    preferredContact: form.preferredContact,
    projectType: resolvedType(form),
    description: form.description.trim(),
    features: form.features.filter((f) => allowed.includes(f)),
    timeline: form.timeline,
    budgetRange: form.budgetRange,
    notes: form.notes.trim(),
    status: "new",
    ...(form.hasLogo !== null && { hasLogo: form.hasLogo }),
    ...(form.needsDomain !== null && { needsDomain: form.needsDomain }),
    ...(form.needsDomain === true &&
      form.domainExtension && { domainExtension: form.domainExtension }),
    ...(form.needsHosting !== null && { needsHosting: form.needsHosting }),
  };
}

/** "GHS 5,000 - 10,000 (~$330 - $670)" → main "GHS 5,000 – 10,000", hint "about $330 – $670". */
export function splitBudget(option: string): { main: string; hint: string } {
  const match = option.match(/^(.*?)\s*\(~(.*)\)$/);
  const dash = (s: string) => s.replace(/ - /g, " – ");
  if (!match) return { main: dash(option), hint: "" };
  return { main: dash(match[1]), hint: `about ${dash(match[2])}` };
}
