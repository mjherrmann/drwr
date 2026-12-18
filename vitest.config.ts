import { defineConfig } from "vitest/config";

/**
 * Root vitest config — inherited by all packages that don't define their own.
 * Packages with a local vitest.config.ts should spread `sharedTestConfig`
 * into their `test` block to stay consistent.
 *
 * Settings focus on maximising parallelism across files while keeping
 * within-file execution safe for tests that share mutable state.
 */
export const sharedTestConfig = {
  fileParallelism: true,
  pool: "threads",
} satisfies NonNullable<Parameters<typeof defineConfig>[0]>["test"];

export default defineConfig({
  resolve: {
    conditions: ["development", "browser", "import", "module", "default"],
  },
  test: sharedTestConfig,
});
