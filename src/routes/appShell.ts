import { matchRoutes } from "react-router-dom";

/**
 * The paths that keep the older app frame: the admin dashboard (/admin,
 * /admin/dashboard, /dashboard) and the client documents (/q/…, /pay/…,
 * /receipt/…, /plan/…). Every other address, unknown ones included, belongs to
 * the site, which has its own 404.
 *
 * Plain strings, not the route elements, so the site doesn't download the
 * admin and client pages just to decide it isn't one of them. appShell.test
 * keeps this list equal to publicRoutes + adminRoutes.
 */
export const SHELL_PATHS = [
  "/pay/:invoiceNumber",
  "/q/:token",
  "/plan/:quoteId",
  "/q/:token/pay/:stageId",
  "/q/:token/paid",
  "/q/:token/invoice/:stageId",
  "/receipt/:reference",
  "/admin",
  "/admin/dashboard",
  "/dashboard",
] as const;

const SHELL_ROUTES = SHELL_PATHS.map((path) => ({ path }));

export function usesAppShell(pathname: string): boolean {
  return matchRoutes(SHELL_ROUTES, pathname) !== null;
}
