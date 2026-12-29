import { useEffect, useState } from "react";

import type { ToolChangedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

/**
 * Track the active tool id, kept in sync with the diagram's Tool_Registry.
 *
 * Initializes from `toolRegistry.getActiveToolId()` and subscribes to
 * `tool:changed` on the engine event bus so chrome (e.g. the connect toggle)
 * reflects tool switches from any source.
 */
export function useActiveTool(): string | null {
  const engine = useDiagramEngine();
  const [activeToolId, setActiveToolId] = useState<string | null>(() =>
    engine.pluginHost.toolRegistry.tryGetActiveToolId(),
  );

  useEffect(() => {
    setActiveToolId(engine.pluginHost.toolRegistry.tryGetActiveToolId());
    const handler = (payload: ToolChangedPayload): void => {
      setActiveToolId(payload.toolId);
    };
    engine.eventBus.on("tool:changed", handler);
    return () => engine.eventBus.off("tool:changed", handler);
  }, [engine]);

  return activeToolId;
}
