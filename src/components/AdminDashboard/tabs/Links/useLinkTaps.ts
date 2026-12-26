import type { TrafficRow } from "@/types/traffic";
import { useTraffic } from "../Traffic/useTraffic";

const PREFIX = "link_tap:";

/** Insights events named `link_tap:<id>`, as tap counts by item id. */
export function tapsFrom(events: TrafficRow[]): Record<string, number> {
  const taps: Record<string, number> = {};
  for (const e of events) {
    const id = e.key.startsWith(PREFIX) ? e.key.slice(PREFIX.length) : "";
    if (id) taps[id] = e.count ?? 0;
  }
  return taps;
}

/**
 * Taps per links-page item over the last 30 days, from the same insights read
 * (and cache) as the Traffic tab. Null while loading or when it can't be read.
 */
export function useLinkTaps(now?: Date) {
  const traffic = useTraffic(30, true, now);
  return {
    taps: traffic.data ? tapsFrom(traffic.data.events ?? []) : null,
    loading: traffic.loading,
    error: traffic.error,
  };
}
