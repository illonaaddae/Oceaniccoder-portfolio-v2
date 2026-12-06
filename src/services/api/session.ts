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
