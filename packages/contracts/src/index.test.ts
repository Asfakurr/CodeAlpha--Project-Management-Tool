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
  MoveTaskRequestSchema,
  ProjectDetailSchema,
  ProjectRoleSchema,
  RegisterRequestSchema,
  SetTaskAssigneesRequestSchema,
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
