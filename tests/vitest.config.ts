import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["api/**/*.test.ts", "security/**/*.test.ts", "realtime/**/*.test.ts"],
  },
});
