/**
 * Static Web Apps sign-in for the admin.
 * One provider, GitHub, registered in public/staticwebapp.config.json. The admin role is
 * assigned on the server by /api/get-roles, from the SWA user ids listed in
 * ADMIN_USER_IDS; the browser only reads it.
 */

export type LoginProvider = "github";

interface ClientPrincipal {
  identityProvider: string;
  userId: string;
  userDetails: string;
  userRoles: string[];
}

/** The signed-in user, or null. Never throws. */
export async function getSwaUser(): Promise<ClientPrincipal | null> {
  try {
    const res = await fetch("/.auth/me", { cache: "no-store" });
    if (!res.ok) return null;
    const { clientPrincipal } = (await res.json()) as { clientPrincipal: ClientPrincipal | null };
    return clientPrincipal;
  } catch {
    return null;
  }
}

/** True when the signed-in user holds the admin role. */
export async function hasSwaAdminSession(): Promise<boolean> {
  const user = await getSwaUser();
  return Boolean(user?.userRoles.includes("admin"));
}

// Static Web Apps documents the return address as a fully qualified URL; a
// bare path like "/admin/dashboard" was dropped and the admin landed on "/".
const absolute = (path: string) => new URL(path, window.location.origin).toString();

export function loginUrl(provider: LoginProvider, returnTo = "/admin/dashboard"): string {
  return `/.auth/login/${provider}?post_login_redirect_uri=${encodeURIComponent(absolute(returnTo))}`;
}

// Signing out lands on the admin sign-in page, which is where both callers
// (the dashboard's Logout and the login page's "sign out") come from.
export function logoutUrl(returnTo = "/admin/dashboard"): string {
  return `/.auth/logout?post_logout_redirect_uri=${encodeURIComponent(absolute(returnTo))}`;
}

// Static Web Apps sends the admin back to "/" after GitHub, whatever
// post_login_redirect_uri says. So the sign-in button notes where the admin
// was going, in this tab only, and the app finishes the trip (LoginReturn).
const RETURN_KEY = "oc:login-return";
const RETURN_TTL_MS = 15 * 60 * 1000;

/** Notes the page to open once the admin is back from signing in. */
export function rememberLoginReturn(to = "/admin/dashboard"): void {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ to, at: Date.now() }));
  } catch {
    // Storage blocked: the admin opens the dashboard by hand, as before.
  }
}

/** The noted page, once, if it is recent and on this site; otherwise null. */
export function takeLoginReturn(): string | null {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    if (!raw) return null;
    const { to, at } = JSON.parse(raw) as { to?: unknown; at?: unknown };
    if (typeof to !== "string" || typeof at !== "number") return null;
    if (Date.now() - at > RETURN_TTL_MS) return null;
    // A path on this site only: "/x", never "//host" or "https://…".
    if (!to.startsWith("/") || to.startsWith("//")) return null;
    return to;
  } catch {
    return null;
  }
}
