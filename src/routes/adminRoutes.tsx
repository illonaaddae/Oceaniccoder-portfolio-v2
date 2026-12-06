import React from "react";
import { Navigate, Route } from "react-router-dom";
import LoadingSpinner from "@/components/LoadingSpinner";
import AdminLogin from "@/components/AdminLogin";
import { AdminDashboard } from "./lazyComponents";

const Fallback = () => <LoadingSpinner />;

interface AdminRoutesProps {
  isAdminLoggedIn: boolean;
  onAdminLogout: () => void;
}

const adminRoutes = ({ isAdminLoggedIn, onAdminLogout }: AdminRoutesProps) => (
  <>
    <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
    <Route
      path="/admin/dashboard"
      element={
        isAdminLoggedIn ? (
          <React.Suspense fallback={<Fallback />}>
            <AdminDashboard onLogout={onAdminLogout} isReadOnly={false} />
          </React.Suspense>
        ) : (
          <AdminLogin />
        )
      }
    />
    <Route
      path="/dashboard"
      element={
        <React.Suspense fallback={<Fallback />}>
          <AdminDashboard isReadOnly={true} />
        </React.Suspense>
      }
    />
  </>
);

export default adminRoutes;
