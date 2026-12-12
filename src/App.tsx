import React, { useState, useEffect, useCallback } from "react";
import { HelmetProvider } from "react-helmet-async";
import { BrowserRouter, Routes, useLocation } from "react-router-dom";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import MainLayout from "./components/MainLayout";
import RouteChangeHandler from "./components/RouteChangeHandler";
import LoginReturn from "./components/AdminLogin/LoginReturn";
import PageViewTracker from "./components/PageViewTracker";
import useTheme from "./hooks/useTheme";
import SiteErrorBoundary, { savedMode } from "./redesign/SiteErrorBoundary";
import clientRoutes from "./routes/publicRoutes";
import adminRoutes from "./routes/adminRoutes";
import { usesAppShell } from "./routes/appShell";
import { incrementSiteViews, hasAdminSession, logoutAdmin } from "./services/api";
import { prefetchRoutes } from "./utils/prefetchRoutes";
import { PREFETCHABLE_ROUTES, RedesignApp } from "./routes/lazyComponents";
import { optOutOfTracking } from "./utils/analytics/consent";

interface AdminProps {
  isAdminLoggedIn: boolean;
  onAdminLogout: () => void;
}

/**
 * The admin dashboard and the client documents, in the older app frame: its
 * theme (html.dark), its <main>, its error screen.
 */
function AppShell({ isAdminLoggedIn, onAdminLogout }: AdminProps) {
  useTheme();
  const location = useLocation();
  return (
    <div className="min-h-dvh bg-white dark:bg-brand-dark-1 text-brand-ocean-1 dark:text-white">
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

/** The site: every other address. */
function Site() {
  const { pathname } = useLocation();
  return (
    <>
      <SiteErrorBoundary resetKey={pathname}>
        <React.Suspense
          fallback={<div className="rd code" data-niche="code" data-mode={savedMode()} />}
        >
          <RedesignApp />
        </React.Suspense>
      </SiteErrorBoundary>
      {/* Compared inline so a flag-off build drops the tracker entirely. */}
      {import.meta.env.VITE_ANALYTICS_ENABLED === "true" && <PageViewTracker />}
    </>
  );
}

function SiteOrAppShell(props: AdminProps) {
  const { pathname } = useLocation();
  return usesAppShell(pathname) ? <AppShell {...props} /> : <Site />;
}

function App() {
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);

  // Warm route chunks once idle. A deploy deletes the content-hashed files an
  // already-open tab points at, and Azure Static Web Apps has no asset
  // retention to prevent that — so getting the modules into the registry early
  // is what actually avoids the "Something went wrong" screen mid-session.
  useEffect(() => {
    prefetchRoutes(PREFETCHABLE_ROUTES);
  }, []);

  // Auth gate: the server-side session is the single source of truth (Static
  // Web Apps with the admin role). The legacy localStorage hash fallback was
  // removed (it exposed VITE_ADMIN_PASSWORD_HASH in the client bundle).
  useEffect(() => {
    hasAdminSession().then((hasSession) => {
      setIsAdminLoggedIn(hasSession);
      // The owner's browser: never count its page views.
      if (hasSession) optOutOfTracking();
    });
  }, []);

  const handleAdminLogout = useCallback(() => {
    logoutAdmin();
    setIsAdminLoggedIn(false);
  }, []);

  // Track site views once per session
  useEffect(() => {
    const hasTrackedView = sessionStorage.getItem("viewTracked");
    if (!hasTrackedView) {
      const timer = setTimeout(() => {
        incrementSiteViews()
          .then(() => sessionStorage.setItem("viewTracked", "true"))
          .catch(console.warn);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <HelmetProvider>
      <BrowserRouter>
        {/* Static Web Apps lands the admin on "/" after GitHub sign-in, which
            is the site; this finishes the trip to the dashboard from there. */}
        <LoginReturn isAdmin={isAdminLoggedIn} />
        <SiteOrAppShell isAdminLoggedIn={isAdminLoggedIn} onAdminLogout={handleAdminLogout} />
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
