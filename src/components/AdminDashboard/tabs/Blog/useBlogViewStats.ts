import { useEffect, useState } from "react";
import { fetchAllBlogViewStats } from "@/services/api/blogViews";
import type { BlogViewStats } from "@/types";

export interface ViewStatsState {
  /** Readership keyed by post id; empty until it loads. */
  stats: Record<string, BlogViewStats>;
  /** Whether the numbers are in, so a zero is never shown for "not loaded". */
  status: "loading" | "ready" | "error";
}

/**
 * Readership for every post, keyed by post id. One request for the whole
 * list rather than one per row.
 */
export function useBlogViewStats(): ViewStatsState {
  const [state, setState] = useState<ViewStatsState>({ stats: {}, status: "loading" });

  useEffect(() => {
    let active = true;
    fetchAllBlogViewStats()
      .then((stats) => {
        if (active) setState({ stats, status: "ready" });
      })
      .catch(() => {
        if (active) setState({ stats: {}, status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
