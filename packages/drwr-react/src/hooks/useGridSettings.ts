import { useCallback, useEffect, useState } from "react";

import type { GridSettings } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface UseGridSettingsResult extends GridSettings {
  /** Toggle grid snapping while preserving `gridUnitPx`. */
  readonly setSnapEnabled: (enabled: boolean) => void;
}

export function useGridSettings(): UseGridSettingsResult {
  const engine = useDiagramEngine();
  const [grid, setGrid] = useState<GridSettings>(() => engine.documentStore.getDocument().grid);

  useEffect(() => {
    const sync = (): void => {
      setGrid(engine.documentStore.getDocument().grid);
    };
    const events = [
      "document:loaded",
      "viewport:changed",
      "node:added",
      "node:removed",
      "grid:changed",
    ] as const;
    for (const event of events) {
      engine.eventBus.on(event, sync);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, sync);
      }
    };
  }, [engine]);

  const setSnapEnabled = useCallback(
    (enabled: boolean) => {
      engine.setGridSnapEnabled(enabled);
    },
    [engine],
  );

  return { ...grid, setSnapEnabled };
}
