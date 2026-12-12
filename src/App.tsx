import React, { useState, useEffect, useCallback } from "react";
import { HelmetProvider } from "react-helmet-async";
import { BrowserRouter, useLocation } from "react-router-dom";
import { PortfolioProvider } from "./Context";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import MainLayout, { isClientDocumentPath } from "./components/MainLayout";
import AnimatedRoutes from "./components/AnimatedRoutes";
import RouteChangeHandler from "./components/RouteChangeHandler";
import LoginReturn from "./components/AdminLogin/LoginReturn";
import PageViewTracker from "./components/PageViewTracker";
import TerminalLoader from "./components/TerminalLoader";
import Chatbot from "./components/Chatbot";
import useTheme from "./hooks/useTheme";
import { incrementSiteViews, hasAdminSession, logoutAdmin } from "./services/api";
import { prefetchRoutes } from "./utils/prefetchRoutes";
import { PREFETCHABLE_ROUTES } from "./routes/lazyComponents";
import { optOutOfTracking } from "./utils/analytics/consent";

// The redesign preview lives at /new, outside the live site's frame.
const RedesignApp = React.lazy(() => import("./redesign/RedesignApp"));
const isRedesignPath = (pathname: string) => pathname === "/new" || pathname.startsWith("/new/");

function SiteOrRedesign({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  if (!isRedesignPath(pathname)) return <>{children}</>;
  return (
    <React.Suspense fallback={<div className="min-h-dvh" />}>
      <RedesignApp />
    </React.Suspense>
  );
}

// Client documents (quotes, invoices, receipts) are for reading and paying; the
// floating chat bubble sat beside their actions and pulled focus from them.
function SiteChatbot() {
  const { pathname } = useLocation();
  if (isClientDocumentPath(pathname)) return null;
  return <Chatbot />;
}

function App() {
  const { theme, toggleTheme } = useTheme();

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);

  // Warm public route chunks once idle. A deploy deletes the content-hashed
  // files an already-open tab points at, and Azure Static Web Apps has no asset
  // retention to prevent that — so getting the modules into the registry early
  // is what actually avoids the "Something went wrong" screen mid-session.
  // The redesign under /new uses none of these pages (they'd cost it ~400 KB),
  // so it skips them; it gets its own list when it replaces the live site.
  useEffect(() => {
    if (isRedesignPath(window.location.pathname)) return;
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
      <PortfolioProvider>
        <div className="min-h-dvh bg-white dark:bg-brand-dark-1 text-brand-ocean-1 dark:text-white">
          <BrowserRouter>
            <SiteOrRedesign>
              <LoginReturn isAdmin={isAdminLoggedIn} />
              <RouteErrorBoundary>
                <MainLayout theme={theme} toggleTheme={toggleTheme}>
                  <TerminalLoader />
                  <React.Suspense
                    fallback={
                      <div className="min-h-dvh" style={{ background: "var(--bg-primary)" }} />
                    }
                  >
                    <AnimatedRoutes
                      isAdminLoggedIn={isAdminLoggedIn}
                      onAdminLogout={handleAdminLogout}
                    />
                    <RouteChangeHandler />
                    {/* Compared inline so a flag-off build drops the tracker entirely. */}
                    {import.meta.env.VITE_ANALYTICS_ENABLED === "true" && <PageViewTracker />}
                    <SiteChatbot />
                  </React.Suspense>
                </MainLayout>
              </RouteErrorBoundary>
            </SiteOrRedesign>
          </BrowserRouter>
        </div>
      </PortfolioProvider>
    </HelmetProvider>
  );
}

export default App;
