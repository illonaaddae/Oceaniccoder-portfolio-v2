import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "./adminHeaders";

/** A testimonial request emailed from the dashboard (/api/testimonial-request). */
export interface TestimonialRequest {
  id: string;
  name: string;
  email: string;
  note?: string;
  sentAt: string;
  status: "sent" | "received";
  /** The testimonial that answered it, once received. */
  testimonialId?: string;
  receivedAt?: string;
}

const PATH = "/api/testimonial-request";

async function call<T>(
  init: { method: "GET" | "POST"; body?: string },
  timeoutMs: number,
  fallback: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(PATH), {
      ...init,
      headers: await adminHeaders(),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection.");
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || fallback);
  return body;
}

/** Every request sent, newest first, and whether sending is switched on. */
export function getTestimonialRequests() {
  return call<{ requests: TestimonialRequest[]; sending: boolean }>(
    { method: "GET" },
    15_000,
    "Couldn't load your requests.",
  );
}

/** Emails them the Kind words link. Resolves once the email has gone. */
export async function sendTestimonialRequest(input: {
  name: string;
  email: string;
  note?: string;
}) {
  const { request } = await call<{ request: TestimonialRequest }>(
    { method: "POST", body: JSON.stringify(input) },
    30_000,
    "Couldn't send the request. Nothing was sent; try again.",
  );
  return request;
}
