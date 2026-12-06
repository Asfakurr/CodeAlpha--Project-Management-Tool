import {
  CreateProjectRequestSchema,
  type CreateProjectRequest,
  type ProjectSummary,
} from "@apm/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";

export function ProjectsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.all,
    queryFn: async () => {
      const data = await apiFetch<{ projects: ProjectSummary[] }>("/projects");
      return data.projects;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateProjectRequest>({
    resolver: zodResolver(CreateProjectRequestSchema),
    defaultValues: { name: "", description: "" },
  });

  const createMutation = useMutation({
    mutationFn: async (input: CreateProjectRequest) => {
      const data = await apiFetch<{ project: ProjectSummary }>("/projects", {
        method: "POST",
        body: JSON.stringify({
          name: input.name,
          description: input.description?.trim() ? input.description.trim() : null,
        }),
      });
      return data.project;
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      reset();
      setShowCreate(false);
      navigate(`/projects/${project.id}`);
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : "Failed to create project");
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Projects</h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a project board or create a new group workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setServerError(null);
            setShowCreate((prev) => !prev);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          <span>New Project</span>
        </button>
      </div>

      {showCreate && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Create project</h2>
          {serverError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {serverError}
            </div>
          )}
          <form
            className="mt-4 space-y-4"
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            noValidate
          >
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="project-name">
                Project name
              </label>
              <input
                id="project-name"
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                {...register("name")}
              />
              {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
            </div>
            <div>
              <label
                className="block text-sm font-medium text-slate-700"
                htmlFor="project-description"
              >
                Description (optional)
              </label>
              <textarea
                id="project-description"
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                {...register("description")}
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {createMutation.isPending ? "Creating..." : "Create Project"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {projectsQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading projects...
        </div>
      ) : projectsQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          <p>Could not load projects.</p>
          <button
            type="button"
            onClick={() => void projectsQuery.refetch()}
            className="mt-2 rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : !projectsQuery.data || projectsQuery.data.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-800">No projects yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Create your first project to start managing boards and tasks.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projectsQuery.data.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-400"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 group-hover:underline">
                    {project.name}
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {project.role}
                  </span>
                </div>
                {project.description && (
                  <p className="mt-2 line-clamp-2 text-sm text-slate-600">{project.description}</p>
                )}
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <Users className="h-3.5 w-3.5" />
                <span>
                  {project.memberCount} {project.memberCount === 1 ? "member" : "members"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
