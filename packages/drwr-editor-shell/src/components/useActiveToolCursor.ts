/**
 * Syncs the active tool ID to a `data-active-tool` attribute on the diagram host
 * element so CSS can apply tool-specific cursors.
 */

import { useEffect } from "react";

import { useActiveTool, useDiagramEngine } from "@drwr/react";

import { getDiagramHostElement } from "./diagramHostDom";

export function useActiveToolCursor(): void {
  const engine = useDiagramEngine();
  const activeToolId = useActiveTool();

  useEffect(() => {
    const host = getDiagramHostElement();
    if (host === null || activeToolId === null) return;

    host.setAttribute("data-active-tool", activeToolId);
    return () => {
      host.removeAttribute("data-active-tool");
    };
  }, [activeToolId, engine]);
}
