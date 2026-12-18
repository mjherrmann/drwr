import { StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { initWasmDocEngine } from "@drwr/core";

import docEngineWasmUrl from "../docEngineWasmUrl";
import { installSharedModules } from "../sharedModules";
import "@drwr/editor-shell/fonts";
import "../styles/index.css";

/** Minimal SPA boot for plugin-lab pages (no auth / collab / product config). */
export async function bootPluginLab(root: ReactElement): Promise<void> {
  const container = document.getElementById("root");
  if (container === null) {
    throw new Error("Root container #root was not found in the document.");
  }

  installSharedModules();
  await initWasmDocEngine(docEngineWasmUrl);

  createRoot(container).render(<StrictMode>{root}</StrictMode>);
}