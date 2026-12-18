import { useEffect, useState } from "react";

import {
  resolveApplicableSelectionTools,
  type ResolveApplicableToolsResult,
  type SelectionToolDefinition,
} from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

const REFRESH_EVENTS = [
  "selection:changed",
  "history:changed",
  "node:styled",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "connector:routingChanged",
  "document:defaultsChanged",
  "document:loaded",
] as const;

function emptyResult(): ResolveApplicableToolsResult {
  return {
    applicableCategories: new Set(),
    applicableTools: [],
    toolsByCategory: new Map(),
  };
}

function resolveFromEngine(
  engine: ReturnType<typeof useDiagramEngine>,
): ResolveApplicableToolsResult {
  const selection = engine.getSelection();
  if (
    selection.nodeIds.length === 0 &&
    selection.connectorIds.length === 0 &&
    selection.groupIds.length === 0
  ) {
    return emptyResult();
  }
  return resolveApplicableSelectionTools({
    selection,
    document: engine.documentStore.getDocument(),
    nodeRegistry: engine.pluginHost.nodeRegistry,
    connectorRegistry: engine.pluginHost.connectorRegistry,
    selectionTools: engine.pluginHost.toolRegistry.listSelectionTools(),
  });
}

/**
 * Resolved Applicable_Tools for the current selection.
 * Subscribes to selection/history/document events so Agreed_Value hosts refresh.
 */
export function useApplicableSelectionTools(): ResolveApplicableToolsResult {
  const engine = useDiagramEngine();
  const [result, setResult] = useState<ResolveApplicableToolsResult>(() =>
    resolveFromEngine(engine),
  );

  useEffect(() => {
    const refresh = (): void => {
      setResult(resolveFromEngine(engine));
    };
    for (const event of REFRESH_EVENTS) {
      engine.eventBus.on(event, refresh);
    }
    return () => {
      for (const event of REFRESH_EVENTS) {
        engine.eventBus.off(event, refresh);
      }
    };
  }, [engine]);

  return result;
}

/**
 * Default_Tool metadata from the Tool_Registry (independent of selection).
 */
export function useDefaultTools(): readonly SelectionToolDefinition[] {
  const engine = useDiagramEngine();
  const [tools, setTools] = useState<readonly SelectionToolDefinition[]>(() =>
    engine.pluginHost.toolRegistry.listDefaultTools(),
  );

  useEffect(() => {
    const refresh = (): void => {
      setTools(engine.pluginHost.toolRegistry.listDefaultTools());
    };
    // Document load may replace plugin-registered tools in tests; selection empty
    // hosts also re-query defaults after history/document events.
    for (const event of ["document:loaded", "history:changed", "selection:changed"] as const) {
      engine.eventBus.on(event, refresh);
    }
    return () => {
      for (const event of ["document:loaded", "history:changed", "selection:changed"] as const) {
        engine.eventBus.off(event, refresh);
      }
    };
  }, [engine]);

  return tools;
}
