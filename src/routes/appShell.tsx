import { createRoutesFromElements, matchRoutes } from "react-router-dom";
import clientRoutes from "./publicRoutes";
import adminRoutes from "./adminRoutes";

// Matching needs only the paths, not who is signed in.
const SHELL_ROUTES = createRoutesFromElements(
  <>
    {clientRoutes}
    {adminRoutes({ isAdminLoggedIn: false, onAdminLogout: () => {} })}
  </>,
);

/**
 * True for the pages that keep the older app frame: the admin dashboard
 * (/admin, /admin/dashboard, /dashboard) and the client documents (/q/…,
 * /pay/…, /receipt/…, /plan/…). Every other address, unknown ones included,
 * belongs to the site, which has its own 404.
 */
export function usesAppShell(pathname: string): boolean {
  return matchRoutes(SHELL_ROUTES, pathname) !== null;
}
