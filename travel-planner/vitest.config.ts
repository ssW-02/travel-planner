import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // tsconfig 里 jsx 是 "preserve"（Next 自己处理），Vitest 需要显式指定自动运行时
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    env: {
      DATABASE_URL: "file:../data/test.db",
      AI_API_KEY: "test-key",
      AI_BASE_URL: "http://127.0.0.1:1/v1",
      AI_MODEL: "test-model",
      UPLOAD_DIR: "./data/test-uploads",
    },
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30000,
    hookTimeout: 60000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
