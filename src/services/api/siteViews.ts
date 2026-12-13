import { privacySignalSet } from "@/utils/analytics/consent";
import { getJson, postJson } from "./dataApi";

export async function getSiteViews(): Promise<number> {
  try {
    return (await getJson<{ count: number }>("/api/counters/site-views")).count;
  } catch {
    return 0;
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
