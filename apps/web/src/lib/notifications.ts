import type { NotificationType } from "@apm/contracts";

export function getNotificationTitle(type: NotificationType): string {
  switch (type) {
    case "TASK_ASSIGNED":
      return "Task assigned";
    case "COMMENT_ADDED":
      return "New comment";
    case "MEMBER_ADDED":
      return "Project member added";
  }
}

export function getNotificationMessage(type: NotificationType): string {
  switch (type) {
    case "TASK_ASSIGNED":
      return "You were assigned to a task.";
    case "COMMENT_ADDED":
      return "You have a new comment on a task.";
    case "MEMBER_ADDED":
      return "You were added to a project.";
  }
}
