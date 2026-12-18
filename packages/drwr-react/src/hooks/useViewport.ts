import { useEffect, useState } from "react";

import type { ViewportState } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

function readViewport(engine: ReturnType<typeof useDiagramEngine>): ViewportState {
  const { panX, panY, zoom } = engine.documentStore.getDocument().viewport;
  return { panX, panY, zoom };
}

/** Active document pan/zoom; updates on `viewport:changed` and `document:loaded`. */
export function useViewport(): ViewportState {
  const engine = useDiagramEngine();
  const [viewport, setViewport] = useState<ViewportState>(() => readViewport(engine));

  useEffect(() => {
    const sync = (): void => {
      setViewport(readViewport(engine));
    };
    const events = ["viewport:changed", "document:loaded"] as const;
    for (const event of events) {
      engine.eventBus.on(event, sync);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, sync);
      }
    };
  }, [engine]);

  return viewport;
}
