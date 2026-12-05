import type { ProjectDetail, ProjectMember, ProjectRole } from "@apm/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Trash2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";
import { useAuth } from "../auth/AuthContext";

export function ProjectSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const detailQuery = useQuery({
    queryKey: queryKeys.projects.detail(projectId ?? ""),
    queryFn: () => apiFetch<ProjectDetail>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });

  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<ProjectRole>("MEMBER");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const name = draftName ?? detailQuery.data?.project.name ?? "";
  const description = draftDescription ?? detailQuery.data?.project.description ?? "";

  const invalidateProject = async () => {
    if (!projectId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all }),
    ]);
  };

  const updateProjectMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() ? description.trim() : null,
        }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setDraftName(null);
      setDraftDescription(null);
      setFeedback("Project details updated.");
      await invalidateProject();
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to update project");
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: () => apiFetch(`/projects/${projectId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      navigate("/projects", { replace: true });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to delete project");
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ member: ProjectMember }>(`/projects/${projectId}/members`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      }),
    onSuccess: async () => {
      setInviteEmail("");
      setErrorMsg(null);
      setFeedback("Member added to project.");
      await invalidateProject();
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to add member");
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: (input: { userId: string; role: ProjectRole }) =>
      apiFetch(`/projects/${projectId}/members/${input.userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role: input.role }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      await invalidateProject();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to update role");
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (targetUserId: string) =>
      apiFetch(`/projects/${projectId}/members/${targetUserId}`, {
        method: "DELETE",
      }),
    onSuccess: async (_res, targetUserId) => {
      setErrorMsg(null);
      if (targetUserId === user?.id) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
        navigate("/projects", { replace: true });
        return;
      }
      await invalidateProject();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to remove member");
    },
  });

  if (detailQuery.isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Loading project settings...
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Unable to load project settings.
      </div>
    );
  }

  const { project, role, members, boards } = detailQuery.data;
  const isOwner = role === "OWNER";
  const defaultBoard = boards[0];

  const handleSaveProject = (e: FormEvent) => {
    e.preventDefault();
    updateProjectMutation.mutate();
  };

  const handleAddMember = (e: FormEvent) => {
    e.preventDefault();
    addMemberMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to={defaultBoard ? `/projects/${project.id}/boards/${defaultBoard.id}` : "/projects"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Board</span>
          </Link>
          <h1 className="text-xl font-semibold text-slate-900">{project.name} — Settings</h1>
        </div>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-800">
          Your role: {role}
        </span>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {errorMsg}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Project details</h2>
        <form className="mt-4 space-y-4" onSubmit={handleSaveProject}>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="settings-name">
              Project name
            </label>
            <input
              id="settings-name"
              type="text"
              disabled={!isOwner}
              value={name}
              onChange={(e) => setDraftName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="settings-desc">
              Description
            </label>
            <textarea
              id="settings-desc"
              rows={2}
              disabled={!isOwner}
              value={description}
              onChange={(e) => setDraftDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
          {isOwner && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={updateProjectMutation.isPending}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Save Changes
              </button>
              <button
                type="button"
                onClick={() => deleteProjectMutation.mutate()}
                disabled={deleteProjectMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete Project</span>
              </button>
            </div>
          )}
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Members ({members.length})</h2>

        {isOwner && (
          <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={handleAddMember}>
            <div className="min-w-[220px] flex-1">
              <label className="block text-xs font-medium text-slate-700" htmlFor="invite-email">
                Add member by email
              </label>
              <input
                id="invite-email"
                type="email"
                required
                placeholder="teammate@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700" htmlFor="invite-role">
                Role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as ProjectRole)}
                className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MEMBER">MEMBER</option>
                <option value="OWNER">OWNER</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={addMemberMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Member</span>
            </button>
          </form>
        )}

        <ul className="mt-5 divide-y divide-slate-200">
          {members.map((member) => {
            const isSelf = member.userId === user?.id;
            return (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {member.user.name} {isSelf ? "(You)" : ""}
                  </p>
                  <p className="text-xs text-slate-500">{member.user.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  {isOwner ? (
                    <select
                      aria-label={`Role for ${member.user.email}`}
                      value={member.role}
                      onChange={(e) =>
                        updateRoleMutation.mutate({
                          userId: member.userId,
                          role: e.target.value as ProjectRole,
                        })
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="MEMBER">MEMBER</option>
                      <option value="OWNER">OWNER</option>
                    </select>
                  ) : (
                    <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                      {member.role}
                    </span>
                  )}

                  {(isOwner || isSelf) && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(member.userId)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {isSelf ? "Leave" : "Remove"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
