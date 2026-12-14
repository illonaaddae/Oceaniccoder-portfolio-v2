import { privacySignalSet } from "@/utils/analytics/consent";
import { getJson, postJson } from "./dataApi";

/** Sessions so far, or null when the counter couldn't be read (never a false 0). */
export async function getSiteViews(): Promise<number | null> {
  try {
    return (await getJson<{ count: number }>("/api/counters/site-views")).count;
  } catch {
    return null;
  }
}

/** Counts this visit; sends nothing under Do Not Track or Global Privacy Control. */
export async function incrementSiteViews(): Promise<number> {
  if (privacySignalSet()) return 0;
  try {
    return (await postJson<{ count: number }>("/api/counters/site-view", {})).count;
  } catch {
    return 0;
  }
}
