import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// Small helper that disables browser scroll restoration (so mounts don't jump)
// and scrolls to the top when the page (pathname) changes. A query-string-only
// change, such as a blog category filter, keeps the reader where they are.
const RouteChangeHandler = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.history && window.history.scrollRestoration) {
        window.history.scrollRestoration = "manual";
      }
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    // Scroll to top on navigation. Use 'auto' to avoid triggering
    // heavy compositor work on mobile (smooth can cause repaints/flashes).
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    } catch (e) {
      // ignore for non-browser environments
    }
  }, [pathname]);

  return null;
};

export default RouteChangeHandler;
