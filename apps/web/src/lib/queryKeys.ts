export const queryKeys = {
  auth: {
    me: ["auth", "me"] as const,
  },
  projects: {
    all: ["projects"] as const,
    detail: (projectId: string) => ["projects", projectId] as const,
  },
  boards: {
    all: ["boards"] as const,
    detail: (boardId: string) => ["boards", boardId] as const,
  },
  tasks: {
    all: ["tasks"] as const,
    detail: (taskId: string) => ["tasks", taskId] as const,
    comments: (taskId: string) => ["tasks", taskId, "comments"] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    unreadCount: () => ["notifications", "unread-count"] as const,
  },
};
