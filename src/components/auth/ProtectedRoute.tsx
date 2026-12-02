import * as React from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ShieldOff } from "lucide-react";
import { AppLayout } from "../layout/AppLayout";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isReady, canAccessPath, user } = useAuth();
  const location = useLocation();

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="h-8 w-8 rounded-full border-2 border-[#35BFA3] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!canAccessPath(location.pathname)) {
    return (
      <AppLayout title="Access Denied" breadcrumbs={[{ label: "Restricted" }]}>
        <div className="mx-auto max-w-lg mt-10 sm:mt-16 px-4 text-center space-y-4">
          <div className="mx-auto w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#F7F7F7] border border-[#DCE2E0] flex items-center justify-center">
            <ShieldOff className="h-7 w-7 sm:h-8 sm:w-8 text-[#0E4D41]" />
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">No access for this role</h2>
          <p className="text-sm text-slate-500">
            Your current role (<span className="font-semibold text-slate-700">{user?.roleLabel}</span>){" "}
            cannot open this page. Switch role from the profile menu or go back to the dashboard.
          </p>
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-[#0E4D41] px-5 text-sm font-bold text-white hover:bg-[#0B3C32] transition-colors"
          >
            Back to Dashboard
          </Link>
        </div>
      </AppLayout>
    );
  }

  return <>{children}</>;
}

/** Redirect authenticated users away from login/signup */
export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isReady } = useAuth();

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="h-8 w-8 rounded-full border-2 border-[#35BFA3] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
