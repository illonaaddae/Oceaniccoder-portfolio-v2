import React, { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Routes, useLocation } from "react-router-dom";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import MainLayout, { isClientDocumentPath } from "./components/MainLayout";
import RouteChangeHandler from "./components/RouteChangeHandler";
import useTheme from "./hooks/useTheme";
import clientRoutes from "./routes/publicRoutes";
import adminRoutes from "./routes/adminRoutes";

/**
 * The dashboard's fonts (src/styles/index.css and tailwind font-heading/body).
 * Only the dashboard asks Google for them: the site's pages and the client
 * documents (QuoteShell) use the self-hosted fonts in src/redesign/redesign.css.
 */
const SHELL_FONTS =
  "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Ysabeau+Office:wght@300;400;500;600;700&display=swap";

/** Adds the preconnects and the stylesheet once; inserted by script, so it doesn't block render. */
function loadShellFonts() {
  if (document.head.querySelector("link[data-shell-fonts]")) return;
  const add = (attrs: Record<string, string>) => {
    const link = document.createElement("link");
    for (const [name, value] of Object.entries(attrs)) link.setAttribute(name, value);
    link.setAttribute("data-shell-fonts", "");
    document.head.appendChild(link);
  };
  add({ rel: "preconnect", href: "https://fonts.googleapis.com" });
  add({ rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" });
  add({ rel: "stylesheet", href: SHELL_FONTS });
}

export interface AdminProps {
  isAdminLoggedIn: boolean;
  onAdminLogout: () => void;
}

/**
 * The admin dashboard and the client documents, in the older app frame: its
 * theme (html.dark), its <main>, its error screen. Loaded on its own (see
 * App.tsx), so the site's pages never download it.
 */
export default function AppShell({ isAdminLoggedIn, onAdminLogout }: AdminProps) {
  useTheme();
  const location = useLocation();
  const clientDocument = isClientDocumentPath(location.pathname);
  useEffect(() => {
    if (!clientDocument) loadShellFonts();
  }, [clientDocument]);
  return (
    <div className="min-h-dvh bg-white dark:bg-brand-dark-1 text-brand-ocean-1 dark:text-white">
      {/* The dashboard's tab name; client documents name theirs (QuoteShell). */}
      {!clientDocument && (
        <Helmet>
          <title>Dashboard · Illona Addae</title>
        </Helmet>
      )}
      <RouteErrorBoundary>
        <MainLayout>
          <React.Suspense
            fallback={<div className="min-h-dvh" style={{ background: "var(--bg-primary)" }} />}
          >
            <Routes location={location} key={location.pathname}>
              {clientRoutes}
              {adminRoutes({ isAdminLoggedIn, onAdminLogout })}
            </Routes>
            <RouteChangeHandler />
          </React.Suspense>
        </MainLayout>
      </RouteErrorBoundary>
    </div>
  );
}
