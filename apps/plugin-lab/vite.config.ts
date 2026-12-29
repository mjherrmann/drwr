import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(appDir, "../..");

type PluginLabBootMode = "render" | "editor";

function readBootMode(): PluginLabBootMode | null {
  const value = process.env.PLUGIN_LAB;
  if (value === "render" || value === "editor") {
    return value;
  }
  return null;
}

/** Dev: map `/` to the render or editor HTML entry (see PLUGIN_LAB). */
function pluginLabRootMiddleware(bootMode: PluginLabBootMode): Plugin {
  const htmlPath =
    bootMode === "editor"
      ? "/plugin-lab-editor.html"
      : "/plugin-lab-render.html";
  return {
    name: "plugin-lab-root",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const raw = req.url ?? "/";
        const q = raw.indexOf("?");
        const pathname = q === -1 ? raw : raw.slice(0, q);
        const search = q === -1 ? "" : raw.slice(q);
        if (pathname === "/" || pathname === "/index.html") {
          req.url = `${htmlPath}${search}`;
        }
        next();
      });
    },
  };
}

const bootMode = readBootMode();

export default defineConfig({
  plugins: [
    react(),
    ...(bootMode !== null ? [pluginLabRootMiddleware(bootMode)] : []),
  ],
  define: {
    __PLUGIN_LAB_BOOT_MODE__: JSON.stringify(bootMode),
  },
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