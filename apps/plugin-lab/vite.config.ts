import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(appDir, "../..");

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ["development", "browser", "import", "module", "default"],
    dedupe: ["@drwr/core", "@drwr/types", "react", "react-dom"],
  },
  build: {
    rollupOptions: {
      input: {
        pluginLabRender: path.resolve(appDir, "plugin-lab-render.html"),
        pluginLabEditor: path.resolve(appDir, "plugin-lab-editor.html"),
      },
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: [repoRoot],
    },
  },
});