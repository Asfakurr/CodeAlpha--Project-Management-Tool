import type { BoardDetail, TaskCard, TaskPriority } from "@apm/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, MessageSquare, Plus, Settings, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Outlet, useParams } from "react-router-dom";
import { ApiError, apiFetch } from "../../lib/apiClient";
import { queryKeys } from "../../lib/queryKeys";

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  LOW: "bg-slate-100 text-slate-700",
  MEDIUM: "bg-amber-100 text-amber-800",
  HIGH: "bg-rose-100 text-rose-800",
};

export function BoardPage() {
  const { projectId, boardId } = useParams<{ projectId: string; boardId: string }>();
  const queryClient = useQueryClient();

  const [newColumnTitle, setNewColumnTitle] = useState("");
  const [renamingColumnId, setRenamingColumnId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [taskTitlesByCol, setTaskTitlesByCol] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const boardQuery = useQuery({
    queryKey: queryKeys.boards.detail(boardId ?? ""),
    queryFn: () => apiFetch<BoardDetail>(`/boards/${boardId}`),
    enabled: Boolean(boardId),
  });

  const invalidateBoard = async () => {
    if (!boardId) return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.boards.detail(boardId) });
  };

  const createColumnMutation = useMutation({
    mutationFn: (title: string) =>
      apiFetch(`/boards/${boardId}/columns`, {
        method: "POST",
        body: JSON.stringify({ title }),
      }),
    onSuccess: async () => {
      setNewColumnTitle("");
      setActionError(null);
      await invalidateBoard();
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Failed to create column");
    },
  });

  const updateColumnMutation = useMutation({
    mutationFn: (input: { columnId: string; title?: string; position?: number }) =>
      apiFetch(`/columns/${input.columnId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.position !== undefined ? { position: input.position } : {}),
        }),
      }),
    onSuccess: async () => {
      setRenamingColumnId(null);
      setRenameTitle("");
      setActionError(null);
      await invalidateBoard();
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Failed to update column");
    },
  });

  const deleteColumnMutation = useMutation({
    mutationFn: (columnId: string) => apiFetch(`/columns/${columnId}`, { method: "DELETE" }),
    onSuccess: async () => {
      setActionError(null);
      await invalidateBoard();
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Failed to delete column");
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: (input: { columnId: string; title: string }) =>
      apiFetch(`/columns/${input.columnId}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title: input.title, priority: "MEDIUM" }),
      }),
    onSuccess: async (_res, vars) => {
      setTaskTitlesByCol((prev) => ({ ...prev, [vars.columnId]: "" }));
      setActionError(null);
      await invalidateBoard();
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Failed to create task");
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (input: { taskId: string; targetColumnId: string; position: number }) =>
      apiFetch(`/tasks/${input.taskId}/move`, {
        method: "PATCH",
        body: JSON.stringify({
          targetColumnId: input.targetColumnId,
          position: input.position,
        }),
      }),
    onSuccess: async () => {
      setActionError(null);
      await invalidateBoard();
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Failed to move task");
    },
  });

  if (boardQuery.isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Loading board...
      </div>
    );
  }

  if (boardQuery.isError || !boardQuery.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <p>Could not load board.</p>
        <Link className="mt-2 inline-block font-medium underline" to="/projects">
          Back to projects
        </Link>
      </div>
    );
  }

  const { board, role, columns } = boardQuery.data;
  const isOwner = role === "OWNER";

  const handleAddColumn = (e: FormEvent) => {
    e.preventDefault();
    if (!newColumnTitle.trim()) return;
    createColumnMutation.mutate(newColumnTitle.trim());
  };

  const handleCreateTask = (columnId: string, e: FormEvent) => {
    e.preventDefault();
    const title = (taskTitlesByCol[columnId] ?? "").trim();
    if (!title) return;
    createTaskMutation.mutate({ columnId, title });
  };

  const handleMoveToColumn = (task: TaskCard, targetColumnId: string) => {
    const targetCol = columns.find((c) => c.id === targetColumnId);
    const position = targetCol ? targetCol.tasks.length : 0;
    moveTaskMutation.mutate({ taskId: task.id, targetColumnId, position });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/projects"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Projects</span>
          </Link>
          <h1 className="text-xl font-semibold text-slate-900">{board.name}</h1>
          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-800">
            {role}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to={`/projects/${projectId}/settings`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Project Settings & Members</span>
          </Link>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {isOwner && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={handleAddColumn}>
          <input
            type="text"
            aria-label="New column title"
            placeholder="New column title..."
            value={newColumnTitle}
            onChange={(e) => setNewColumnTitle(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={createColumnMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add Column</span>
          </button>
        </form>
      )}

      <div className="flex items-start gap-4 overflow-x-auto pb-4">
        {columns.map((column, colIndex) => (
          <section
            key={column.id}
            data-testid={`board-column-${column.id}`}
            className="flex w-80 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-100/80 p-3"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              {renamingColumnId === column.id ? (
                <form
                  className="flex flex-1 items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameTitle.trim()) {
                      updateColumnMutation.mutate({
                        columnId: column.id,
                        title: renameTitle.trim(),
                      });
                    }
                  }}
                >
                  <input
                    type="text"
                    aria-label="Rename column"
                    value={renameTitle}
                    onChange={(e) => setRenameTitle(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded bg-slate-900 px-2 py-1 text-xs text-white"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-800">{column.title}</h2>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                    {column.tasks.length}
                  </span>
                </div>
              )}

              {isOwner && (
                <div className="flex items-center gap-1">
                  {colIndex > 0 && (
                    <button
                      type="button"
                      aria-label={`Move column ${column.title} left`}
                      onClick={() =>
                        updateColumnMutation.mutate({
                          columnId: column.id,
                          position: colIndex - 1,
                        })
                      }
                      className="rounded p-1 text-slate-500 hover:bg-slate-200"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {colIndex < columns.length - 1 && (
                    <button
                      type="button"
                      aria-label={`Move column ${column.title} right`}
                      onClick={() =>
                        updateColumnMutation.mutate({
                          columnId: column.id,
                          position: colIndex + 1,
                        })
                      }
                      className="rounded p-1 text-slate-500 hover:bg-slate-200"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingColumnId(column.id);
                      setRenameTitle(column.title);
                    }}
                    className="rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-200"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete column ${column.title}`}
                    onClick={() => deleteColumnMutation.mutate(column.id)}
                    className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {column.tasks.map((task) => (
                <article
                  key={task.id}
                  data-testid={`task-card-${task.id}`}
                  className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/projects/${projectId}/boards/${board.id}/tasks/${task.id}`}
                      className="text-sm font-medium text-slate-900 hover:underline"
                    >
                      {task.title}
                    </Link>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_STYLES[task.priority]}`}
                    >
                      {task.priority}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        <span>{task.commentCount}</span>
                      </span>
                      {task.assignees.length > 0 && (
                        <span>{task.assignees.map((a) => a.name.split(" ")[0]).join(", ")}</span>
                      )}
                    </div>
                    <select
                      aria-label={`Move task ${task.title} to column`}
                      value={task.columnId}
                      onChange={(e) => handleMoveToColumn(task, e.target.value)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-700"
                    >
                      {columns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              ))}
            </div>

            <form
              className="mt-3 flex items-center gap-1.5"
              onSubmit={(e) => handleCreateTask(column.id, e)}
            >
              <input
                type="text"
                aria-label={`New task in ${column.title}`}
                placeholder={`Add task to ${column.title}...`}
                value={taskTitlesByCol[column.id] ?? ""}
                onChange={(e) =>
                  setTaskTitlesByCol((prev) => ({ ...prev, [column.id]: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={createTaskMutation.isPending}
                className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Add
              </button>
            </form>
          </section>
        ))}
      </div>

      <Outlet />
    </div>
  );
}
