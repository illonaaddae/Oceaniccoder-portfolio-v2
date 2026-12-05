// The CV store, as /api/cv returns it (api/shared/cv/model.js). Site items
// with no entry are on the CV by default; an entry holds what differs.

export type CvSection = "education" | "experience" | "projects" | "certifications";

/** The site collection each section links to. */
export type CvSourceCollection = "education" | "journey" | "projects" | "certifications";

interface Stamped {
  id: string;
  scope: "me";
  createdAt: string;
  updatedAt: string;
}

export interface CvLink {
  label: string;
  /** https: or mailto: only. */
  url: string;
}

export interface CvAward {
  id: string;
  title: string;
  issuer: string;
  year: string;
}

export interface CvActivity {
  id: string;
  org: string;
  location: string;
  title: string;
  period: string;
  bullets: string[];
}

export interface CvSkillLine {
  id: string;
  label: string;
  items: string;
}

export interface CvProfileInput {
  header: { name: string; title: string; lines: string[]; links: CvLink[] };
  awards: CvAward[];
  coCurricular: CvActivity[];
  skills: CvSkillLine[];
  /** Only "on-request": no referee details are stored. */
  references: { mode: "on-request"; text: string };
  footnotes: string[];
}

export interface CvProfile extends Stamped, CvProfileInput {
  kind: "profile";
}

/** Overrides of the linked site record, or a CV-only entry's own text. */
export interface CvEntryFields {
  title?: string;
  org?: string;
  location?: string;
  period?: string;
  subtitle?: string;
  issuer?: string;
  date?: string;
  label?: string;
  gpa?: string;
  gpaScale?: string;
  expectedGraduation?: string;
}

export interface CvApprovedText {
  roleLine: string;
  bullets: string[];
}

export interface CvEntry extends Stamped {
  kind: "entry";
  section: CvSection;
  /** Null for a CV-only entry. */
  source: { collection: CvSourceCollection; id: string } | null;
  show: boolean;
  /** Ascending within the section. */
  order: number;
  fields: CvEntryFields;
  /** The only text the CV uses. Projects stay off the CV until this is set. */
  /**
   * The text on the CV. `by: "ai"` marks text the AI wrote by itself (on a
   * project save or the bulk button) that the owner hasn't checked yet; the
   * AI rewrites it when the project's facts change, and never touches text
   * without it.
   */
  approved:
    | (CvApprovedText & {
        approvedAt: string;
        by?: "ai";
        factsHash?: string;
        /** What the AI flagged in its own text (claims it couldn't ground). */
        warnings?: string[];
      })
    | null;
  /** An AI draft waiting for approval; never on the CV. */
  draft: (CvApprovedText & { warnings: string[]; createdAt: string }) | null;
  sourceNotes: string;
}

export interface CvEntryInput {
  /** Set to edit a CV-only entry; a linked entry's id comes from its source. */
  id?: string;
  section?: CvSection;
  source?: { collection: CvSourceCollection; id: string } | null;
  show?: boolean;
  order?: number;
  fields?: CvEntryFields;
  approved?: CvApprovedText | null;
  sourceNotes?: string;
}

interface CvSourceRecord {
  $id: string;
  $createdAt?: string;
}

/** The site records entries link to, with only the fields the CV uses. */
export interface CvSources {
  education: (CvSourceRecord & {
    institution?: string;
    degree?: string;
    field?: string;
    period?: string;
    location?: string;
    gpa?: string;
    isVisible?: boolean;
    displayOrder?: number;
  })[];
  journey: (CvSourceRecord & {
    role?: string;
    company?: string;
    period?: string;
    location?: string;
    achievements?: string[];
    order?: number;
  })[];
  projects: (CvSourceRecord & { title?: string; year?: string; role?: string; status?: string })[];
  certifications: (CvSourceRecord & { title?: string; issuer?: string; date?: string })[];
}

export interface CvWarning {
  /** From the join (load and preview), or from the page layout (preview only). */
  code:
    | "no-profile"
    | "orphan"
    | "waiting-for-approval"
    | "header-overflow"
    | "link-scheme"
    | "overflow"
    | "pages";
  entryId: string | null;
  message: string;
}

export interface CvSectionItem {
  id: string;
  show: boolean;
  orphan: boolean;
}

/** Whether AI drafts are set up on the server, and today's use of the daily cap. */
export interface CvAiStatus {
  enabled: boolean;
  used: number;
  cap: number;
  /** The AI service the CV text is sent to, e.g. "OpenAI" (from CV_AI_BASE_URL). */
  service?: string;
}

export interface CvData {
  ai: CvAiStatus;
  /** Null until the profile is first saved. */
  profile: CvProfile | null;
  entries: CvEntry[];
  sources: CvSources;
  /**
   * Each section in CV order, shown or not, then its orphans (entries whose
   * site item is gone). `id` is an entry id, or for a site item with no entry
   * yet the id its entry would get. `reorder` takes these ids.
   */
  sections: Record<CvSection, CvSectionItem[]>;
  warnings: CvWarning[];
  /** Null until the first publish. */
  publish: CvPublishSummary | null;
  /**
   * The store version this data was read at, sent back with every write so a
   * write from a screen that is behind is refused. Null before the first write.
   */
  version: string | null;
}

/** One published PDF, kept in the private archive (api/shared/cv/publish.js). */
export interface CvVersion {
  version: number;
  file: string;
  pages: number;
  bytes: number;
  hash: string;
  /** What caused it, e.g. "Edited a project" or "You published". */
  trigger: string;
  publishedAt: string;
}

/** What `load` shows of publishing. */
export interface CvPublishSummary {
  /** The version the public link should serve. */
  current: number;
  /** The version the public file holds; behind when it differs from `current`. */
  synced: number;
  /** Automatic updates are off (after a rollback, or by hand). */
  paused: boolean;
  /** The last automatic update failed. */
  behind: { at: string; message: string } | null;
  /** The public file, without a cache-busting query. */
  latestUrl: string;
  /** Newest first. */
  versions: CvVersion[];
}

export interface CvPublishResult {
  status: "published" | "synced" | "unchanged" | "paused" | "off" | "empty" | "failed";
  version?: number;
  behind?: boolean;
}

/** A CV built as it would publish now, not stored anywhere. */
export interface CvPreview {
  pdfBase64: string;
  pages: number;
  warnings: CvWarning[];
}

/** An item the import found, as importPreview returns it (api/shared/cv/importMatch.js). */
export interface CvImportItem {
  /** `section:index`, stable within one preview. */
  key: string;
  section: CvSection;
  fields: CvEntryFields;
  /** Experience and projects only; becomes a draft. */
  text: CvApprovedText | null;
  /** What it already is: an entry or a site record, or null for a new CV-only item. */
  match: {
    entryId: string;
    label: string;
    source: { collection: CvSourceCollection; id: string } | null;
  } | null;
}

/** What the import read from the CV, before anything is stored. */
export interface CvImportPreview {
  header: CvProfileInput["header"];
  awards: Omit<CvAward, "id">[];
  coCurricular: Omit<CvActivity, "id">[];
  skills: Omit<CvSkillLine, "id">[];
  footnotes: string[];
  items: CvImportItem[];
}

/** The ticked parts of a preview, sent to importApply. */
export type CvImportApply = Omit<CvImportPreview, "items"> & {
  items: Pick<CvImportItem, "section" | "fields" | "text">[];
};

export interface CvImportResult {
  added: number;
  /** Items whose CV points went on as approved text. */
  kept: number;
  profileFilled: string[];
}

/** What `writeWithAi` did for one project (api/shared/cv/autoText.js). */
export interface CvAutoTextResult {
  status: "written" | "kept" | "unchanged" | "hidden";
  entry?: CvEntry;
}
