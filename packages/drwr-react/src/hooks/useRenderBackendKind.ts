import { useEffect, useState } from "react";

import type { RenderBackendKind } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export function useRenderBackendKind(): RenderBackendKind {
  const engine = useDiagramEngine();
  const [kind, setKind] = useState<RenderBackendKind>(() => engine.getRenderBackendKind());

  useEffect(() => {
    const handler = (payload: { kind: RenderBackendKind }): void => {
      setKind(payload.kind);
    };
    engine.eventBus.on("renderBackend:changed", handler);
    return () => engine.eventBus.off("renderBackend:changed", handler);
  }, [engine]);

  return kind;
}
