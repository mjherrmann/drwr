import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const pkgDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(pkgDir, "../..");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@drwr/core": path.resolve(repoRoot, "packages/drwr-core/src"),
      "@drwr/react": path.resolve(repoRoot, "packages/drwr-react/src"),
    },
  },
  build: {
    lib: {
      entry: {
        index: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
        fonts: fileURLToPath(new URL("./src/fonts.ts", import.meta.url)),
      },
      formats: ["es"],
      fileName: (format, entryName) => `${entryName}.js`,
    },
    sourcemap: true,
    rollupOptions: {
      external: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        /^@drwr\//,
        /^@codemirror\//,
        /^codemirror$/,
        /^@fontsource\//,
      ],
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    setupFiles: [path.resolve(repoRoot, "vitest.setup.ts")],
  },
});