import { useEffect, useState } from "react";

import type { HistoryChangedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface HistoryState {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export function useHistoryState(): HistoryState {
  const engine = useDiagramEngine();
  const [state, setState] = useState<HistoryState>(() => ({
    canUndo: engine.canUndo(),
    canRedo: engine.canRedo(),
  }));

  useEffect(() => {
    const handler = (payload: HistoryChangedPayload): void => {
      setState({ canUndo: payload.canUndo, canRedo: payload.canRedo });
    };
    engine.eventBus.on("history:changed", handler);
    return () => engine.eventBus.off("history:changed", handler);
  }, [engine]);

  return state;
}
