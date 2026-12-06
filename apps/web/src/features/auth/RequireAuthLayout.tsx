import { FolderKanban, LogOut } from "lucide-react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { NotificationsMenu } from "../../features/notifications/NotificationsMenu";
import { useAuth } from "./AuthContext";

export function RequireAuthLayout() {
  const { user, isLoading, logout } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              to="/projects"
              className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900"
            >
              <FolderKanban className="h-5 w-5 text-slate-800" />
              <span>apmTools</span>
            </Link>
            <nav aria-label="Primary navigation">
              <Link
                to="/projects"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Projects
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <NotificationsMenu />
            <div className="text-right text-xs sm:text-sm">
              <p className="font-medium text-slate-800">{user.name}</p>
              <p className="hidden text-xs text-slate-500 sm:block">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
