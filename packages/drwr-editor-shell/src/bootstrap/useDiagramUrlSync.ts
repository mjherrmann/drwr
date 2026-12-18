/**
 * Keep the SPA address bar on `/d/{activeDiagramId}` as the user switches tabs.
 */

import { useEffect } from "react";

import type { DiagramEngine } from "@drwr/core";

import { syncDiagramUrl } from "./diagramRoute";

export function useDiagramUrlSync(engine: DiagramEngine): void {
  useEffect(() => {
    const sync = (): void => {
      syncDiagramUrl(String(engine.documentStore.getDocument().id));
    };
    sync();
    engine.eventBus.on("document:loaded", sync);
    return () => {
      engine.eventBus.off("document:loaded", sync);
    };
  }, [engine]);
}
