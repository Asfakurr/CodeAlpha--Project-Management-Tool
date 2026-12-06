import type { ProjectDetail } from "@apm/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams } from "react-router-dom";
import { apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";

export function ProjectRedirectPage() {
  const { projectId } = useParams<{ projectId: string }>();

  const projectQuery = useQuery({
    queryKey: queryKeys.projects.detail(projectId ?? ""),
    queryFn: () => apiFetch<ProjectDetail>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });

  if (projectQuery.isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Loading project board...
      </div>
    );
  }

  if (projectQuery.isError || !projectQuery.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <p>Unable to open this project.</p>
        <Link className="mt-2 inline-block font-medium underline" to="/projects">
          Back to projects
        </Link>
      </div>
    );
  }

  const defaultBoard = projectQuery.data.boards[0];
  if (defaultBoard) {
    return <Navigate to={`/projects/${projectId}/boards/${defaultBoard.id}`} replace />;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
      <p>No boards found in this project.</p>
      <Link
        className="mt-2 inline-block font-medium underline"
        to={`/projects/${projectId}/settings`}
      >
        Open project settings
      </Link>
    </div>
  );
}
