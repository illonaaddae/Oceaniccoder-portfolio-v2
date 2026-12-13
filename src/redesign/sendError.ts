// postJson's own fallback when the server sent no message, e.g. "POST /api/x failed (404)".
const TECHNICAL = /^(GET|POST|PUT|PATCH|DELETE) \S+ failed \(\d+\)$/;

/**
 * Why a visitor form didn't send, in words the visitor can act on, or "" when
 * there's nothing useful to add. Server messages are already written for
 * visitors; request paths and status codes are not.
 */
export function sendErrorDetail(err: unknown): string {
  // fetch rejects with a TypeError when the connection drops.
  if (err instanceof TypeError) return "Your connection dropped. Check it and try again.";
  if (!(err instanceof Error) || !err.message) return "";
  return TECHNICAL.test(err.message) ? "" : err.message;
}
