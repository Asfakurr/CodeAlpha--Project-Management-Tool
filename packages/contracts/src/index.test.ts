import { describe, expect, it } from "vitest";
import { ApiErrorBodySchema, ERROR_CODES, HealthResponseSchema } from "./index.js";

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
});
