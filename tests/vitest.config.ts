import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "db/**/*.test.ts",
      "api/**/*.test.ts",
      "security/**/*.test.ts",
      "realtime/**/*.test.ts",
    ],
    fileParallelism: false,
  },
});
