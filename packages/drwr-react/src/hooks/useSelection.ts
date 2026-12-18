import { useEffect, useState } from "react";

import type { SelectionChangedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export function useSelection(): SelectionChangedPayload {
  const engine = useDiagramEngine();
  const [selection, setSelection] = useState<SelectionChangedPayload>(() => ({
    nodeIds: engine.getSelection().nodeIds,
    connectorIds: engine.getSelection().connectorIds,
    groupIds: engine.getSelection().groupIds,
  }));

  useEffect(() => {
    const handler = (payload: SelectionChangedPayload): void => {
      setSelection(payload);
    };
    engine.eventBus.on("selection:changed", handler);
    return () => engine.eventBus.off("selection:changed", handler);
  }, [engine]);

  return selection;
}
