import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "./adminHeaders";
import type { Traffic } from "@/types/traffic";

const TIMEOUT_MS = 15000;
export const NOT_DEPLOYED =
  "This site can't read traffic yet. Visits are still being recorded, and they show here once the new dashboard is live.";

export class InsightsError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "InsightsError";
    this.status = status;
  }
}

/** Site traffic between two UTC days, inclusive (admin only). */
export async function getTraffic(from: string, to: string): Promise<Traffic> {
  const qs = new URLSearchParams({ from, to });
  let res: Response;
  try {
    res = await fetch(apiUrl(`/api/admin-insights/traffic?${qs}`), {
      headers: await adminHeaders(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new InsightsError("Couldn't reach the server. Check your connection.", 0);
  }
  // No function at that address: a site from before the Traffic page, which
  // records visits but can't read them back yet.
  if (res.status === 404) throw new InsightsError(NOT_DEPLOYED, 404);
  const body = (await res.json().catch(() => ({}))) as Partial<Traffic> & { error?: string };
  if (!res.ok)
    throw new InsightsError(body.error ?? "Traffic data is unavailable right now.", res.status);
  return body as Traffic;
}
