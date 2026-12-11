import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.model.test.ts"],
    globalSetup: ["tests/helpers/model-runtime.ts"],
    fileParallelism: false,
    testTimeout: 300000,
    hookTimeout: 300000,
  },
});
