import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../features/auth/AuthContext";
import { LoginPage } from "../features/auth/LoginPage";
import { RegisterPage } from "../features/auth/RegisterPage";
import { RequireAuthLayout } from "../features/auth/RequireAuthLayout";
import { BoardPage } from "../features/boards/BoardPage";
import { TaskDetailModal } from "../features/boards/TaskDetailModal";
import { ProjectRedirectPage } from "../features/projects/ProjectRedirectPage";
import { ProjectSettingsPage } from "../features/projects/ProjectSettingsPage";
import { ProjectsPage } from "../features/projects/ProjectsPage";
import { RealtimeProvider } from "../lib/realtime/RealtimeProvider";
import { ToastProvider } from "../lib/toast/ToastProvider";
import { queryClient } from "../lib/queryClient";

function NotFoundFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <section className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold">Page not found</h1>
        <Link
          className="mt-3 inline-block text-sm font-medium text-slate-700 underline"
          to="/projects"
        >
          Return to projects
        </Link>
      </section>
    </main>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <RealtimeProvider>
              <Routes>
                <Route path="/" element={<Navigate to="/projects" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                <Route element={<RequireAuthLayout />}>
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route path="/projects/:projectId" element={<ProjectRedirectPage />} />
                  <Route path="/projects/:projectId/settings" element={<ProjectSettingsPage />} />
                  <Route path="/projects/:projectId/boards/:boardId" element={<BoardPage />}>
                    <Route path="tasks/:taskId" element={<TaskDetailModal />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFoundFallback />} />
              </Routes>
            </RealtimeProvider>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
