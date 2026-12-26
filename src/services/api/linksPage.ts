import { COLLECTIONS } from "./collections";
import type { Settings } from "../../types";
import { listRows, manageCreate, manageList, manageUpdate } from "./dataApi";
import { DEFAULT_LINKS_PAGE, parseLinksPage, type LinksPage } from "../../redesign/links/model";

const KEY = "links_page";

/** The row as /api/manage sends it: with its version, for If-Match. */
type Row = Settings & { $etag?: string };

/** Where the saved page lives and which version of it was read. */
export type LinksRow = { rowId: string | null; etag: string | null };
const QUERY = { where: { key: KEY } };

/** The page a visitor sees. A failed read shows the starting content. */
export async function getPublicLinksPage(): Promise<LinksPage> {
  try {
    const { documents } = await listRows<Settings>(COLLECTIONS.SETTINGS, QUERY);
    return parseLinksPage(documents[0]?.value);
  } catch {
    return DEFAULT_LINKS_PAGE;
  }
}

/** Shown in the Links tab when the saved row holds something it can't read. */
export const UNREADABLE = "Your saved links page couldn't be read.";

/**
 * The saved page, hidden entries included. Rejects when the row can't be read,
 * or holds a value that isn't a links page, so the dashboard never saves the
 * starting content over it. With no row, a copy of the starting content.
 */
export async function getAdminLinksPage(): Promise<LinksRow & { page: LinksPage }> {
  const { documents } = await manageList<Row>(COLLECTIONS.SETTINGS, QUERY);
  const row = documents[0];
  if (!row) return { rowId: null, etag: null, page: window.structuredClone(DEFAULT_LINKS_PAGE) };
  const page = parseLinksPage(row.value);
  // parseLinksPage gives the shared starting object back only when the value fails.
  if (page === DEFAULT_LINKS_PAGE) throw new Error(UNREADABLE);
  return { rowId: row.$id, etag: row.$etag ?? null, page };
}

/**
 * Saves the page, creating the row the first time. An update sends the
 * version last read or saved, so a change made meanwhile elsewhere (another
 * tab, another device) is refused with a 409, never overwritten. Returns the
 * row and its new version.
 */
export async function saveLinksPage(
  rowId: string | null,
  page: LinksPage,
  etag: string | null = null,
): Promise<LinksRow> {
  const value = JSON.stringify(page);
  const row = rowId
    ? await manageUpdate<Row>(COLLECTIONS.SETTINGS, rowId, { value }, undefined, {
        ifMatch: etag ?? undefined,
      })
    : await manageCreate<Row>(COLLECTIONS.SETTINGS, { key: KEY, value });
  return { rowId: row.$id, etag: row.$etag ?? null };
}
