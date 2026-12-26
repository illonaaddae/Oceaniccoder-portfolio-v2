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

/**
 * The saved page, hidden entries included. Rejects when the row can't be read,
 * so the dashboard never saves the starting content over it.
 */
export async function getAdminLinksPage(): Promise<{ rowId: string | null; page: LinksPage }> {
  const { documents } = await manageList<Settings>(COLLECTIONS.SETTINGS, QUERY);
  const row = documents[0];
  return { rowId: row?.$id ?? null, page: parseLinksPage(row?.value) };
}

/** Saves the page and returns its row id, creating the row the first time. */
export async function saveLinksPage(rowId: string | null, page: LinksPage): Promise<string> {
  const value = JSON.stringify(page);
  const row = rowId
    ? await manageUpdate<Settings>(COLLECTIONS.SETTINGS, rowId, { value })
    : await manageCreate<Settings>(COLLECTIONS.SETTINGS, { key: KEY, value });
  return row.$id;
}
