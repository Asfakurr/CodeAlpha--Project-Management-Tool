import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkDbHealth, closeDbPool } from "./client.js";

describe("db client health check", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(async () => {
    await closeDbPool();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("returns 'unconfigured' when DATABASE_URL is unset", async () => {
    await expect(checkDbHealth()).resolves.toBe("unconfigured");
  });

  it("returns 'unconfigured' when DATABASE_URL is empty whitespace", async () => {
    process.env.DATABASE_URL = "   ";
    await expect(checkDbHealth()).resolves.toBe("unconfigured");
  });
});
