import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**", "tests/**/*.model.test.ts"],
    fileParallelism: true,
    maxWorkers: 2,
    testTimeout: 10000,
  },
});
