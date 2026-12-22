import type { QuoteDraft } from "@/types/quote";

/**
 * A copy of the quote editor's unsaved work in this browser, so a page reload
 * (a new deploy, a crash, a closed tab) doesn't lose a half-written quote.
 * One slot per saved quote, and one for a quote not saved yet ("new").
 */
export interface DraftBackup {
  draft: QuoteDraft;
  /** The quote the work belongs to once saved, so restoring never makes a second one. */
  savedId?: string;
  /** When it was written (ms since epoch). */
  at: number;
}

const PREFIX = "oc.quoteDraft.";
// Old enough that nobody means to come back to it.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const backupKey = (quoteId?: string) => `${PREFIX}${quoteId || "new"}`;

export function readBackup(key: string, now = Date.now()): DraftBackup | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const b = parsed as Partial<DraftBackup> | null;
    const ok =
      !!b &&
      typeof b.at === "number" &&
      !!b.draft &&
      typeof b.draft === "object" &&
      Array.isArray(b.draft.items) &&
      typeof b.draft.clientName === "string" &&
      (b.savedId === undefined || typeof b.savedId === "string");
    if (!ok || now - (b.at as number) > MAX_AGE_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return b as DraftBackup;
  } catch {
    return null;
  }
}

/** Returns false when the browser refused (private mode, storage full). */
export function writeBackup(key: string, backup: DraftBackup): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(backup));
    return true;
  } catch {
    return false;
  }
}

/** Every stored copy, e.g. on sign-out, so client details don't stay behind. */
export function clearAllBackups() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage unavailable: nothing stored */
  }
}

/** Drops copies past their age, so old client details don't linger unopened. */
export function sweepExpiredBackups(now = Date.now()) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => readBackup(k, now));
  } catch {
    /* storage unavailable */
  }
}

export function clearBackup(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}
