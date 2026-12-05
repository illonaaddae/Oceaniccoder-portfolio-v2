import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "./adminHeaders";
import type {
  CvApprovedText,
  CvAutoTextResult,
  CvData,
  CvEntry,
  CvEntryInput,
  CvImportApply,
  CvImportPreview,
  CvImportResult,
  CvPreview,
  CvProfile,
  CvProfileInput,
  CvPublishResult,
  CvSection,
} from "@/types/cv";

export class CvApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "CvApiError";
    this.status = status;
  }
}

/** One admin-only action on /api/cv. */
async function call<T>(action: string, input: object = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl("/api/cv"), {
      method: "POST",
      headers: await adminHeaders(),
      body: JSON.stringify({ action, ...input }),
    });
  } catch {
    throw new CvApiError("Couldn't reach the server. Check your connection and try again.", 0);
  }
  let body: { error?: string };
  try {
    body = await res.json();
  } catch {
    throw new CvApiError(`Unexpected response from the server (${res.status}).`, res.status);
  }
  if (!res.ok) throw new CvApiError(body.error || "Something went wrong.", res.status);
  return body as T;
}

/** The `version` from the load the screen was built from; see CvData. */
type Version = string | null;

export const cvApi = {
  load: () => call<CvData>("load"),
  saveProfile: (profile: CvProfileInput, version: Version) =>
    call<{ profile: CvProfile }>("saveProfile", { profile, version }),
  saveEntry: (entry: CvEntryInput, version: Version) =>
    call<{ entry: CvEntry }>("saveEntry", { entry, version }),
  /** `id` may be a site item's entry id that has no entry yet; one is created. */
  setShown: (id: string, show: boolean, version: Version) =>
    call<{ entry: CvEntry }>("setShown", { id, show, version }),
  /** `ids`: every item of the section, in the new order. */
  reorder: (section: CvSection, ids: string[], version: Version) =>
    call<{ entries: CvEntry[] }>("reorder", { section, ids, version }),
  deleteEntry: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteEntry", { id, version }),
  /** Renders the CV from what is stored now; writes nothing. */
  preview: () => call<CvPreview>("preview"),
  /** Reads a CV's text into a proposal; uses one AI draft and stores nothing else. */
  importPreview: (text: string, version: Version) =>
    call<CvImportPreview>("importPreview", { text, version }),
  /** Adds the ticked parts of a preview: empty profile fields, entries and drafts. */
  importApply: (body: CvImportApply, version: Version) =>
    call<CvImportResult>("importApply", { ...body, version }),
  /** Asks the AI for a project's role line and bullets, kept as a draft. */
  draft: (id: string, version: Version) => call<{ entry: CvEntry }>("draft", { id, version }),
  /** Stores the edited draft as the approved text and clears the draft. */
  approveDraft: (id: string, text: CvApprovedText, version: Version) =>
    call<{ entry: CvEntry }>("approveDraft", { id, ...text, version }),
  discardDraft: (id: string, version: Version) =>
    call<{ entry: CvEntry }>("discardDraft", { id, version }),
  /** Writes a project's CV text with AI and puts it on the CV, marked as AI text. */
  writeWithAi: (id: string) => call<CvAutoTextResult>("writeWithAi", { id }),
  /** Makes AI text the owner's own, so the AI won't rewrite it. */
  confirmText: (id: string, version: Version) =>
    call<{ entry: CvEntry }>("confirmText", { id, version }),
  /** Builds the PDF and puts it at the public link; turns automatic updates on. */
  publish: (version: Version) => call<CvPublishResult>("publish", { version }),
  /** Puts an archived version back at the public link and pauses automatic updates. */
  rollback: (number: number, version: Version) =>
    call<{ version: number }>("rollback", { number, version }),
  setAutoUpdate: (on: boolean, version: Version) =>
    call<{ paused: boolean }>("setAutoUpdate", { on, version }),
  /** "Update it now": puts the live version at the public link; a rollback stays. */
  updatePublic: (version: Version) => call<CvPublishResult>("updatePublic", { version }),
  /** A link to one archived version that works for ten minutes. */
  openVersion: (number: number) => call<{ url: string }>("openVersion", { number }),
};
