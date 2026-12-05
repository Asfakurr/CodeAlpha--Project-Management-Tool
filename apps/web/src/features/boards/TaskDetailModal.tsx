import type { BoardDetail, Comment, TaskCard, TaskPriority } from "@apm/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError, apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";
import { useAuth } from "../auth/AuthContext";

export function TaskDetailModal() {
  const { projectId, boardId, taskId } = useParams<{
    projectId: string;
    boardId: string;
    taskId: string;
  }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const boardData = queryClient.getQueryData<BoardDetail>(queryKeys.boards.detail(boardId ?? ""));

  const taskQuery = useQuery({
    queryKey: queryKeys.tasks.detail(taskId ?? ""),
    queryFn: async () => {
      const data = await apiFetch<{ task: TaskCard }>(`/tasks/${taskId}`);
      return data.task;
    },
    enabled: Boolean(taskId),
  });

  const commentsQuery = useQuery({
    queryKey: queryKeys.tasks.comments(taskId ?? ""),
    queryFn: async () => {
      const data = await apiFetch<{ comments: Comment[] }>(`/tasks/${taskId}/comments`);
      return data.comments;
    },
    enabled: Boolean(taskId),
  });

  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [draftPriority, setDraftPriority] = useState<TaskPriority | null>(null);
  const [draftDueDate, setDraftDueDate] = useState<string | null>(null);
  const [newComment, setNewComment] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const task = taskQuery.data;
  const title = draftTitle ?? task?.title ?? "";
  const description = draftDescription ?? task?.description ?? "";
  const priority = draftPriority ?? task?.priority ?? "MEDIUM";
  const dueDate = draftDueDate ?? (task?.dueDate ? task.dueDate.slice(0, 10) : "");

  const closeModal = () => {
    navigate(`/projects/${projectId}/boards/${boardId}`);
  };

  const invalidateTaskAndBoard = async () => {
    await Promise.all([
      taskId
        ? queryClient.invalidateQueries({ queryKey: queryKeys.tasks.detail(taskId) })
        : Promise.resolve(),
      taskId
        ? queryClient.invalidateQueries({ queryKey: queryKeys.tasks.comments(taskId) })
        : Promise.resolve(),
      boardId
        ? queryClient.invalidateQueries({ queryKey: queryKeys.boards.detail(boardId) })
        : Promise.resolve(),
    ]);
  };

  const updateTaskMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() ? description.trim() : null,
          priority,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : null,
        }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setDraftTitle(null);
      setDraftDescription(null);
      setDraftPriority(null);
      setDraftDueDate(null);
      await invalidateTaskAndBoard();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to save task");
    },
  });

  const setAssigneesMutation = useMutation({
    mutationFn: (userIds: string[]) =>
      apiFetch(`/tasks/${taskId}/assignees`, {
        method: "PUT",
        body: JSON.stringify({ userIds }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setDraftTitle(null);
      setDraftDescription(null);
      setDraftPriority(null);
      setDraftDueDate(null);
      await invalidateTaskAndBoard();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to update assignees");
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: () => apiFetch(`/tasks/${taskId}`, { method: "DELETE" }),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.boards.detail(boardId) });
      }
      closeModal();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to delete task");
    },
  });

  const createCommentMutation = useMutation({
    mutationFn: (body: string) =>
      apiFetch(`/tasks/${taskId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: async () => {
      setNewComment("");
      setErrorMsg(null);
      await invalidateTaskAndBoard();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to post comment");
    },
  });

  const updateCommentMutation = useMutation({
    mutationFn: (input: { commentId: string; body: string }) =>
      apiFetch(`/comments/${input.commentId}`, {
        method: "PATCH",
        body: JSON.stringify({ body: input.body }),
      }),
    onSuccess: async () => {
      setEditingCommentId(null);
      setEditingCommentBody("");
      setErrorMsg(null);
      await invalidateTaskAndBoard();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to update comment");
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) => apiFetch(`/comments/${commentId}`, { method: "DELETE" }),
    onSuccess: async () => {
      setErrorMsg(null);
      setDraftTitle(null);
      setDraftDescription(null);
      setDraftPriority(null);
      setDraftDueDate(null);
      await invalidateTaskAndBoard();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to delete comment");
    },
  });

  const members = boardData?.members ?? [];
  const role = boardData?.role ?? "MEMBER";
  const canDeleteTask = Boolean(task && (role === "OWNER" || task.createdBy === user?.id));

  const handleSaveTask = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    updateTaskMutation.mutate();
  };

  const handleToggleAssignee = (memberUserId: string) => {
    if (!task) return;
    const current = new Set(task.assignees.map((a) => a.id));
    if (current.has(memberUserId)) {
      current.delete(memberUserId);
    } else {
      current.add(memberUserId);
    }
    setAssigneesMutation.mutate(Array.from(current));
  };

  const handleAddComment = (e: FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    createCommentMutation.mutate(newComment.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Task details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-semibold text-slate-900">Task Details</h2>
          <button
            type="button"
            aria-label="Close task modal"
            onClick={closeModal}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {errorMsg}
          </div>
        )}

        {taskQuery.isLoading ? (
          <p className="py-8 text-center text-sm text-slate-600">Loading task...</p>
        ) : !task ? (
          <p className="py-8 text-center text-sm text-red-600">Task not found.</p>
        ) : (
          <div className="mt-4 space-y-6">
            <form className="space-y-4" onSubmit={handleSaveTask}>
              <div>
                <label className="block text-xs font-medium text-slate-700" htmlFor="task-title">
                  Title
                </label>
                <input
                  id="task-title"
                  type="text"
                  value={title}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  className="block text-xs font-medium text-slate-700"
                  htmlFor="task-description"
                >
                  Description
                </label>
                <textarea
                  id="task-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    className="block text-xs font-medium text-slate-700"
                    htmlFor="task-priority"
                  >
                    Priority
                  </label>
                  <select
                    id="task-priority"
                    value={priority}
                    onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700" htmlFor="task-due">
                    Due date
                  </label>
                  <input
                    id="task-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDraftDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={updateTaskMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Save Task
                </button>
                {canDeleteTask && (
                  <button
                    type="button"
                    onClick={() => deleteTaskMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete Task</span>
                  </button>
                )}
              </div>
            </form>

            {members.length > 0 && (
              <section className="border-t border-slate-200 pt-4">
                <h3 className="text-sm font-semibold text-slate-900">Assignees</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {members.map((member) => {
                    const assigned = task.assignees.some((a) => a.id === member.userId);
                    return (
                      <label
                        key={member.userId}
                        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                          assigned
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white text-slate-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={assigned}
                          onChange={() => handleToggleAssignee(member.userId)}
                          className="sr-only"
                        />
                        <span>{member.user.name}</span>
                      </label>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="border-t border-slate-200 pt-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Comments ({commentsQuery.data?.length ?? task.commentCount})
              </h3>

              <form className="mt-3 flex gap-2" onSubmit={handleAddComment}>
                <input
                  type="text"
                  aria-label="Add a comment"
                  placeholder="Write a comment..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={createCommentMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Post
                </button>
              </form>

              <ul className="mt-4 space-y-3">
                {(commentsQuery.data ?? []).map((comment) => {
                  const isAuthor = comment.authorId === user?.id;
                  const canDeleteComment = isAuthor || role === "OWNER";
                  return (
                    <li
                      key={comment.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-800">
                          {comment.author?.name ?? "Unknown user"}
                        </span>
                        <div className="flex items-center gap-2">
                          {isAuthor && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(comment.id);
                                setEditingCommentBody(comment.body);
                              }}
                              className="hover:underline"
                            >
                              Edit
                            </button>
                          )}
                          {canDeleteComment && (
                            <button
                              type="button"
                              onClick={() => deleteCommentMutation.mutate(comment.id)}
                              className="text-red-600 hover:underline"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                      {editingCommentId === comment.id ? (
                        <form
                          className="mt-2 flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingCommentBody.trim()) {
                              updateCommentMutation.mutate({
                                commentId: comment.id,
                                body: editingCommentBody.trim(),
                              });
                            }
                          }}
                        >
                          <input
                            type="text"
                            aria-label="Edit comment"
                            value={editingCommentBody}
                            onChange={(e) => setEditingCommentBody(e.target.value)}
                            className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            className="rounded bg-slate-900 px-3 py-1 text-xs text-white"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <p className="mt-1 text-sm text-slate-800">{comment.body}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
