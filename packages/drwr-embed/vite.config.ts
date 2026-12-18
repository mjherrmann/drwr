import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Built-in plugins are private workspace packages — bundle them into the
 * published embed artifact so public consumers do not depend on them.
 * Public runtime deps (`@drwr/core`, `linkedom`) stay external.
 */
export default defineConfig({
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: "index",
    },
    sourcemap: true,
    rollupOptions: {
      external: ["@drwr/core", "linkedom"],
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.ts"],
  },
});
