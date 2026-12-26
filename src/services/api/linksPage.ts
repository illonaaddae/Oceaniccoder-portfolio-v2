import { COLLECTIONS } from "./collections";
import type { Settings } from "../../types";
import { listRows, manageCreate, manageList, manageUpdate } from "./dataApi";
import { DEFAULT_LINKS_PAGE, parseLinksPage, type LinksPage } from "../../redesign/links/model";

const KEY = "links_page";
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
export async function getAdminLinksPage(): Promise<{ rowId: string | null; page: LinksPage }> {
  const { documents } = await manageList<Settings>(COLLECTIONS.SETTINGS, QUERY);
  const row = documents[0];
  if (!row) return { rowId: null, page: window.structuredClone(DEFAULT_LINKS_PAGE) };
  const page = parseLinksPage(row.value);
  // parseLinksPage gives the shared starting object back only when the value fails.
  if (page === DEFAULT_LINKS_PAGE) throw new Error(UNREADABLE);
  return { rowId: row.$id, page };
}

/** Saves the page and returns its row id, creating the row the first time. */
export async function saveLinksPage(rowId: string | null, page: LinksPage): Promise<string> {
  const value = JSON.stringify(page);
  const row = rowId
    ? await manageUpdate<Settings>(COLLECTIONS.SETTINGS, rowId, { value })
    : await manageCreate<Settings>(COLLECTIONS.SETTINGS, { key: KEY, value });
  return row.$id;
}
