import { useCallback, useEffect, useState } from "react";
import { getTraffic } from "@/services/api/insights";
import type { Traffic } from "@/types/traffic";

const DAY_MS = 864e5;
const FRESH_MS = 60_000;

/** The last `days` UTC days, today included. */
export function lastDays(days: number, now = new Date()): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  return { from, to };
}

// One request per range, shared by the Overview and the Traffic page, and
// reused for a minute so switching tabs doesn't ask again.
const cache = new Map<string, { at: number; promise: Promise<Traffic> }>();

function load(from: string, to: string, force: boolean): Promise<Traffic> {
  const key = `${from}|${to}`;
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < FRESH_MS) return hit.promise;
  const promise = getTraffic(from, to);
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => cache.delete(key));
  return promise;
}

/** Test helper: forget every cached range. */
export function clearTrafficCache() {
  cache.clear();
}

export interface TrafficState {
  data: Traffic | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useTraffic(days: number, enabled = true, now?: Date): TrafficState {
  const [data, setData] = useState<Traffic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [run, setRun] = useState(0);
  const today = (now ?? new Date()).toISOString().slice(0, 10);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const { from, to } = lastDays(days, new Date(`${today}T12:00:00Z`));
    setLoading(true);
    setError(null);
    load(from, to, run > 0).then(
      (t) => {
        if (!active) return;
        setData(t);
        setLoading(false);
      },
      (err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Traffic data is unavailable right now.");
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [days, enabled, today, run]);

  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { data, error, loading, reload };
}
