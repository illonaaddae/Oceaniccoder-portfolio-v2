import { apiUrl } from "@/utils/apiUrl";

/**
 * In the signed-in admin dashboard, reads go through /api/manage so drafts,
 * hidden images and pending comments show up there. Everywhere else, the
 * read-only /dashboard included, reads go through /api/data.
 *
 * The dashboard turns this on; it's also tied to the /admin path so that
 * leaving the dashboard goes back to public reads without relying on an
 * effect cleanup (StrictMode runs cleanups between its double effect runs).
 */
let adminReads = false;
export function setAdminReads(enabled: boolean): void {
  adminReads = enabled;
}
/** True only in the signed-in admin dashboard, the one place private rows are read. */
export const readsAsAdmin = () => adminReads && window.location.pathname.startsWith("/admin");
const readBase = () => (readsAsAdmin() ? "/api/manage" : "/api/data");

export interface ListOptions {
  /** Equality filters. `$id`, `$createdAt` and `$updatedAt` work too. */
  where?: Record<string, string | number | boolean>;
  orderBy?: string;
  dir?: "asc" | "desc";
  limit?: number;
}

/** Same shape as Appwrite's listDocuments response. */
export interface DocumentList<T> {
  total: number;
  documents: T[];
}

/** How long a read may take before it gives up, so a page never waits on a hung request. */
export const READ_TIMEOUT_MS = 8000;
const MANAGE_READ_TIMEOUT_MS = 20_000;

/** Aborts after `ms`, where AbortSignal.timeout is missing (Safari before 16). */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const controller = new AbortController();
  const reason = Object.assign(new Error("The read timed out."), { name: "TimeoutError" });
  setTimeout(() => controller.abort(reason), ms);
  return controller.signal;
}

/** One signal that aborts when either does, where AbortSignal.any is missing. */
function eitherSignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const controller = new AbortController();
  for (const s of [a, b]) {
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

export async function getJson<T>(path: string, { signal }: RequestOptions = {}): Promise<T> {
  const timeout = timeoutSignal(READ_TIMEOUT_MS);
  const res = await fetch(apiUrl(path), {
    signal: signal ? eitherSignal(signal, timeout) : timeout,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `GET ${path} failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** Visible rows of a public collection. */
export function listRows<T = Record<string, unknown>>(
  collection: string,
  { where, orderBy, dir, limit }: ListOptions = {},
): Promise<DocumentList<T>> {
  const params = new URLSearchParams();
  if (where && Object.keys(where).length > 0) params.set("where", JSON.stringify(where));
  if (orderBy) params.set("orderBy", orderBy);
  if (dir) params.set("dir", dir);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return getJson(`${readBase()}/${collection}${query ? `?${query}` : ""}`);
}

export interface RequestOptions {
  /** Aborts the request, e.g. AbortSignal.timeout(ms). */
  signal?: AbortSignal;
}

/** POSTs JSON; rejects with the server's error message on failure. */
export async function postJson<T>(
  path: string,
  body: unknown,
  { signal }: RequestOptions = {},
): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `POST ${path} failed (${res.status})`);
  return data;
}

/**
 * Saves a visitor submission (comment, message, booking, inquiry,
 * testimonial). `turnstileToken` comes from useTurnstile(); the server sets
 * status and approval fields itself.
 */
export function submitRow<T>(
  collection: string,
  fields: object,
  turnstileToken: string | null | undefined,
  extra: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<T> {
  if (!turnstileToken) {
    return Promise.reject(new Error("Please wait for the spam check to finish, then try again."));
  }
  return postJson(`/api/submit/${collection}`, { ...fields, ...extra, turnstileToken }, options);
}

/** One row by id. Rejects if it doesn't exist or isn't public. */
export function getRow<T = Record<string, unknown>>(collection: string, id: string): Promise<T> {
  return getJson(`${readBase()}/${collection}/${encodeURIComponent(id)}`);
}

// ── Admin writes (/api/manage, admin role only) ─────────────────────────────

function withQuery(path: string, query?: Record<string, string>): string {
  return query ? `${path}?${new URLSearchParams(query)}` : path;
}

async function manage<T>(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const headers = {
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    ...extraHeaders,
  };
  const res = await fetch(apiUrl(`/api/manage/${path}`), {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
    // Reads give up rather than hang (a whole collection can be large).
    // Writes are left alone: aborting one doesn't undo it on the server.
    signal: method === "GET" ? timeoutSignal(MANAGE_READ_TIMEOUT_MS) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    // The status rides along: a 409 (changed meanwhile) reads differently from a 400.
    throw Object.assign(new Error(data.error || `${method} ${path} failed (${res.status})`), {
      status: res.status,
    });
  }
  return data;
}

/** Every row of a collection, hidden ones included (admin only). */
export function manageList<T = Record<string, unknown>>(
  collection: string,
  options: ListOptions = {},
): Promise<DocumentList<T>> {
  const params = new URLSearchParams();
  if (options.where && Object.keys(options.where).length > 0) {
    params.set("where", JSON.stringify(options.where));
  }
  if (options.orderBy) params.set("orderBy", options.orderBy);
  if (options.dir) params.set("dir", options.dir);
  if (options.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  return manage("GET", `${collection}${query ? `?${query}` : ""}`);
}

/** Creates a row; the server assigns $id and timestamps. */
export function manageCreate<T>(
  collection: string,
  fields: object,
  query?: Record<string, string>,
): Promise<T> {
  return manage("POST", withQuery(collection, query), fields);
}

/**
 * Merges `fields` into a row and returns the updated row. With `ifMatch` (the
 * row's `$etag` from its last read or save), the server saves only if nobody
 * changed the row since, and answers 409 otherwise.
 */
export function manageUpdate<T>(
  collection: string,
  id: string,
  fields: object,
  query?: Record<string, string>,
  { ifMatch }: { ifMatch?: string } = {},
): Promise<T> {
  return manage(
    "PATCH",
    withQuery(`${collection}/${encodeURIComponent(id)}`, query),
    fields,
    ifMatch ? { "If-Match": ifMatch } : {},
  );
}

export function manageDelete(collection: string, id: string): Promise<void> {
  return manage("DELETE", `${collection}/${encodeURIComponent(id)}`);
}
