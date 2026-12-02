import { describe, expect, it } from "vitest";
import {
  ApiErrorBodySchema,
  AuthSessionDataSchema,
  ERROR_CODES,
  HealthResponseSchema,
  LoginRequestSchema,
  ProjectRoleSchema,
  RegisterRequestSchema,
} from "./index.js";

describe("@apm/contracts baseline schemas", () => {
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
        id: "550e8400-e29b-41d4-a716-446655440000",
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
});
