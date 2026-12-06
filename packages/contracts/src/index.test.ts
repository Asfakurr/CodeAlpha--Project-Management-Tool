import { describe, expect, it } from "vitest";
import {
  ApiErrorBodySchema,
  AuthSessionDataSchema,
  BoardDetailSchema,
  CommentSchema,
  CreateCommentRequestSchema,
  CreateProjectRequestSchema,
  CreateTaskRequestSchema,
  ERROR_CODES,
  HealthResponseSchema,
  LoginRequestSchema,
  MarkAllNotificationsReadRequestSchema,
  MarkAllNotificationsReadResponseSchema,
  MarkNotificationReadRequestSchema,
  MarkNotificationReadResponseSchema,
  MoveTaskRequestSchema,
  NotificationListResponseSchema,
  NotificationSchema,
  ProjectDetailSchema,
  ProjectRoleSchema,
  RealtimeCommentCreatedEventSchema,
  RealtimeCommentDeletedEventSchema,
  RealtimeColumnCreatedEventSchema,
  RealtimeColumnDeletedEventSchema,
  RealtimeColumnUpdatedEventSchema,
  RealtimeEventNameSchema,
  RealtimeEventSchema,
  RealtimeNotificationNewEventSchema,
  RealtimeProjectMemberRemovedEventSchema,
  RealtimeTaskCreatedEventSchema,
  RealtimeTaskDeletedEventSchema,
  RealtimeTaskMovedEventSchema,
  RealtimeTaskUpdatedEventSchema,
  RegisterRequestSchema,
  SetTaskAssigneesRequestSchema,
  TaskCardSchema,
  UnreadCountResponseSchema,
} from "./index.js";

const SAMPLE_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("@apm/contracts baseline and Wave 2 schemas", () => {
  it("validates uniform error envelope", () => {
    const parsed = ApiErrorBodySchema.parse({
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: "Invalid input",
        details: [{ field: "email", message: "Required" }],
        requestId: "req-123",
      },
    });
    expect(parsed.error.code).toBe("VALIDATION_ERROR");
  });

  it("validates health response schema", () => {
    const parsed = HealthResponseSchema.parse({ status: "ok", db: "up" });
    expect(parsed.status).toBe("ok");
  });

  it("validates Wave 1 auth and role schemas", () => {
    expect(ProjectRoleSchema.parse("OWNER")).toBe("OWNER");
    expect(ProjectRoleSchema.parse("MEMBER")).toBe("MEMBER");

    const reg = RegisterRequestSchema.parse({
      name: "  Alice Doe ",
      email: "alice@example.com",
      password: "Password123!",
    });
    expect(reg.name).toBe("Alice Doe");

    const login = LoginRequestSchema.parse({
      email: "alice@example.com",
      password: "Password123!",
    });
    expect(login.email).toBe("alice@example.com");

    const session = AuthSessionDataSchema.parse({
      user: {
        id: SAMPLE_UUID,
        name: "Alice Doe",
        email: "alice@example.com",
        avatarUrl: null,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
      csrfToken: "csrf-token-sample",
    });
    expect(session.user.email).toBe("alice@example.com");
  });

  it("validates Wave 2 project, board, task, and comment contracts", () => {
    expect(CreateProjectRequestSchema.parse({ name: "  Alpha  " }).name).toBe("Alpha");
    expect(CreateTaskRequestSchema.parse({ title: "Build UI" }).priority).toBe("MEDIUM");
    expect(MoveTaskRequestSchema.parse({ targetColumnId: SAMPLE_UUID, position: 0 }).position).toBe(
      0,
    );
    expect(SetTaskAssigneesRequestSchema.parse({ userIds: [SAMPLE_UUID] }).userIds).toHaveLength(1);
    expect(CreateCommentRequestSchema.parse({ body: "  Looks good  " }).body).toBe("Looks good");

    const projectDetail = ProjectDetailSchema.parse({
      project: {
        id: SAMPLE_UUID,
        name: "Project Alpha",
        description: null,
        ownerId: SAMPLE_UUID,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
      role: "OWNER",
      members: [],
      boards: [],
    });
    expect(projectDetail.role).toBe("OWNER");

    const boardDetail = BoardDetailSchema.parse({
      board: {
        id: SAMPLE_UUID,
        projectId: SAMPLE_UUID,
        name: "Main Board",
        position: 1000,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
      role: "MEMBER",
      columns: [],
      members: [],
    });
    expect(boardDetail.board.name).toBe("Main Board");

    const comment = CommentSchema.parse({
      id: SAMPLE_UUID,
      taskId: SAMPLE_UUID,
      authorId: SAMPLE_UUID,
      author: { id: SAMPLE_UUID, name: "Alice", email: "alice@apm.local", avatarUrl: null },
      body: "Hello",
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    });
    expect(comment.body).toBe("Hello");
  });
});

describe("@apm/contracts Wave 3 notification and realtime schemas", () => {
  const TIMESTAMP = "2026-12-05T00:00:00.000Z";

  const validNotification = {
    id: SAMPLE_UUID,
    recipientId: SAMPLE_UUID,
    projectId: SAMPLE_UUID,
    taskId: SAMPLE_UUID,
    type: "TASK_ASSIGNED",
    payload: { taskId: SAMPLE_UUID, assigneeId: SAMPLE_UUID },
    readAt: null,
    createdAt: TIMESTAMP,
  };

  it("validates TASK_ASSIGNED, COMMENT_ADDED, and MEMBER_ADDED notifications", () => {
    expect(NotificationSchema.parse({ ...validNotification, type: "TASK_ASSIGNED" }).type).toBe(
      "TASK_ASSIGNED",
    );
    expect(NotificationSchema.parse({ ...validNotification, type: "COMMENT_ADDED" }).type).toBe(
      "COMMENT_ADDED",
    );
    expect(
      NotificationSchema.parse({
        ...validNotification,
        type: "MEMBER_ADDED",
        taskId: null,
        payload: { projectId: SAMPLE_UUID, memberId: SAMPLE_UUID, role: "MEMBER" },
      }).type,
    ).toBe("MEMBER_ADDED");
  });

  it("rejects invalid notification types and missing required identifiers", () => {
    expect(NotificationSchema.safeParse({ ...validNotification, type: "BOGUS" }).success).toBe(
      false,
    );
    expect(
      NotificationSchema.safeParse({ ...validNotification, recipientId: undefined }).success,
    ).toBe(false);
    expect(NotificationSchema.safeParse({ ...validNotification, id: "not-a-uuid" }).success).toBe(
      false,
    );
  });

  it("validates notification read/unread representation", () => {
    expect(NotificationSchema.parse({ ...validNotification, readAt: null }).readAt).toBeNull();
    expect(NotificationSchema.parse({ ...validNotification, readAt: TIMESTAMP }).readAt).toBe(
      TIMESTAMP,
    );
  });

  it("validates notification API contracts", () => {
    const notification = NotificationSchema.parse(validNotification);
    expect(
      NotificationListResponseSchema.parse({ notifications: [notification] }).notifications,
    ).toHaveLength(1);
    expect(UnreadCountResponseSchema.parse({ unreadCount: 2 }).unreadCount).toBe(2);
    expect(
      MarkNotificationReadRequestSchema.parse({ notificationId: SAMPLE_UUID }).notificationId,
    ).toBe(SAMPLE_UUID);
    expect(
      MarkNotificationReadResponseSchema.parse({
        notification: { ...notification, readAt: TIMESTAMP },
      }).notification.readAt,
    ).toBe(TIMESTAMP);
    expect(MarkAllNotificationsReadRequestSchema.parse({})).toEqual({});
    expect(MarkAllNotificationsReadResponseSchema.parse({ unreadCount: 0 }).unreadCount).toBe(0);

    expect(UnreadCountResponseSchema.safeParse({ unreadCount: -1 }).success).toBe(false);
    expect(
      MarkNotificationReadRequestSchema.safeParse({ notificationId: "not-a-uuid" }).success,
    ).toBe(false);
    expect(MarkAllNotificationsReadResponseSchema.safeParse({ unreadCount: -1 }).success).toBe(
      false,
    );
  });

  it("validates realtime event payloads for every ADR-005 event", () => {
    const taskCard = TaskCardSchema.parse({
      id: SAMPLE_UUID,
      projectId: SAMPLE_UUID,
      columnId: SAMPLE_UUID,
      title: "Build UI",
      description: null,
      priority: "MEDIUM",
      dueDate: null,
      position: 0,
      createdBy: SAMPLE_UUID,
      assignees: [],
      commentCount: 0,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    });

    expect(
      RealtimeTaskCreatedEventSchema.parse({ type: "task:created", task: taskCard }).type,
    ).toBe("task:created");
    expect(
      RealtimeTaskUpdatedEventSchema.parse({ type: "task:updated", task: taskCard }).type,
    ).toBe("task:updated");
    expect(
      RealtimeTaskMovedEventSchema.parse({
        type: "task:moved",
        taskId: SAMPLE_UUID,
        columnId: SAMPLE_UUID,
        position: 3,
      }).type,
    ).toBe("task:moved");
    expect(
      RealtimeTaskDeletedEventSchema.parse({ type: "task:deleted", taskId: SAMPLE_UUID }).type,
    ).toBe("task:deleted");
    expect(
      RealtimeColumnCreatedEventSchema.parse({
        type: "column:created",
        column: {
          id: SAMPLE_UUID,
          boardId: SAMPLE_UUID,
          projectId: SAMPLE_UUID,
          title: "Backlog",
          position: 0,
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        },
      }).type,
    ).toBe("column:created");
    expect(
      RealtimeColumnUpdatedEventSchema.parse({
        type: "column:updated",
        columnId: SAMPLE_UUID,
        title: "Done",
        position: 5,
      }).type,
    ).toBe("column:updated");
    expect(
      RealtimeColumnDeletedEventSchema.parse({ type: "column:deleted", columnId: SAMPLE_UUID })
        .type,
    ).toBe("column:deleted");
    expect(
      RealtimeCommentCreatedEventSchema.parse({
        type: "comment:created",
        comment: {
          id: SAMPLE_UUID,
          taskId: SAMPLE_UUID,
          authorId: SAMPLE_UUID,
          author: { id: SAMPLE_UUID, name: "Alice", email: "alice@apm.local", avatarUrl: null },
          body: "Hello",
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        },
      }).type,
    ).toBe("comment:created");
    expect(
      RealtimeCommentDeletedEventSchema.parse({
        type: "comment:deleted",
        commentId: SAMPLE_UUID,
        taskId: SAMPLE_UUID,
      }).type,
    ).toBe("comment:deleted");
    expect(
      RealtimeNotificationNewEventSchema.parse({
        type: "notification:new",
        notification: NotificationSchema.parse(validNotification),
      }).type,
    ).toBe("notification:new");
    expect(
      RealtimeProjectMemberRemovedEventSchema.parse({
        type: "project:member_removed",
        projectId: SAMPLE_UUID,
        userId: SAMPLE_UUID,
      }).type,
    ).toBe("project:member_removed");
  });

  it("rejects malformed realtime event payloads", () => {
    expect(
      RealtimeTaskMovedEventSchema.safeParse({
        type: "task:moved",
        taskId: SAMPLE_UUID,
        columnId: SAMPLE_UUID,
        position: -1,
      }).success,
    ).toBe(false);
    expect(RealtimeTaskDeletedEventSchema.safeParse({ type: "task:deleted" }).success).toBe(false);
    expect(
      RealtimeTaskMovedEventSchema.safeParse({
        type: "task:moved",
        taskId: "not-a-uuid",
        columnId: SAMPLE_UUID,
        position: 1,
      }).success,
    ).toBe(false);
    expect(
      RealtimeEventSchema.safeParse({
        type: "task:moved",
        taskId: SAMPLE_UUID,
        columnId: SAMPLE_UUID,
        position: -1,
      }).success,
    ).toBe(false);
    expect(RealtimeEventNameSchema.safeParse("task:created:extra").success).toBe(false);
  });
});
