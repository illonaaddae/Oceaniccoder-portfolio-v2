import React from "react";
import { Helmet } from "react-helmet-async";
import { Routes, useLocation } from "react-router-dom";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import MainLayout, { isClientDocumentPath } from "./components/MainLayout";
import RouteChangeHandler from "./components/RouteChangeHandler";
import useTheme from "./hooks/useTheme";
import clientRoutes from "./routes/publicRoutes";
import adminRoutes from "./routes/adminRoutes";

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
  return (
    <div className="min-h-dvh bg-white dark:bg-brand-dark-1 text-brand-ocean-1 dark:text-white">
      {/* The dashboard's tab name; client documents name theirs (QuoteShell). */}
      {!isClientDocumentPath(location.pathname) && (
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
