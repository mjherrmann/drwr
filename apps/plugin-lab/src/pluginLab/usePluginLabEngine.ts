import { useCallback, useEffect, useMemo, useState } from "react";

import type { DiagramEngine, DocumentId } from "@drwr/core";

import { bootstrapDiagramEngine } from "@drwr/editor-shell";
import {
  createDiagramEngine,
  isPersistencePluginLive,
  PLUGIN_LAB_DB_NAME,
} from "@drwr/editor-shell";
import type { PluginLabMode } from "./pluginLabMode";
import {
  readBuiltinToolsEnabled,
  readEnabledPluginIds,
  writeBuiltinToolsEnabled,
  writeEnabledPluginIds,
} from "./pluginLabStorage";

export interface PluginLabEngineState {
  readonly engine: DiagramEngine | null;
  readonly ready: boolean;
  readonly error: Error | null;
  readonly engineSessionKey: number;
  readonly initialOpenIds: readonly DocumentId[];
  readonly enabledPluginIds: ReadonlySet<string>;
  readonly builtinToolsEnabled: boolean;
  readonly togglePluginId: (id: string) => void;
  readonly setBuiltinToolsEnabled: (enabled: boolean) => void;
}

export interface UsePluginLabEngineOptions {
  readonly mode: PluginLabMode;
  readonly installSelectionToolUi: boolean;
}

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) {
    if (!b.has(id)) return false;
  }
  return true;
}

export function usePluginLabEngine(options: UsePluginLabEngineOptions): PluginLabEngineState {
  const { mode, installSelectionToolUi } = options;

  const [enabledPluginIds, setEnabledPluginIdsState] = useState<ReadonlySet<string>>(() =>
    readEnabledPluginIds(mode),
  );
  const [builtinToolsEnabled, setBuiltinToolsEnabledState] = useState(() =>
    readBuiltinToolsEnabled(mode),
  );
  const [engineSessionKey, setEngineSessionKey] = useState(0);
  const [engine, setEngine] = useState<DiagramEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [initialOpenIds, setInitialOpenIds] = useState<readonly DocumentId[]>([]);

  const enabledKey = useMemo(
    () => [...enabledPluginIds].sort().join("\0"),
    [enabledPluginIds],
  );

  useEffect(() => {
    writeEnabledPluginIds(mode, enabledPluginIds);
    writeBuiltinToolsEnabled(mode, builtinToolsEnabled);

    let cancelled = false;
    setReady(false);
    setError(null);
    setEngine(null);

    const nextEngine = createDiagramEngine({
      dbName: PLUGIN_LAB_DB_NAME,
      enabledPluginIds,
      registerBuiltinTools: builtinToolsEnabled,
      installSelectionToolUi,
    });

    void (async () => {
      try {
        let openIds: readonly DocumentId[];
        if (isPersistencePluginLive(nextEngine)) {
          const result = await bootstrapDiagramEngine(nextEngine);
          openIds = result.openIds;
        } else {
          openIds = [nextEngine.documentStore.getDocument().id];
        }
        if (!cancelled) {
          setEngine(nextEngine);
          setInitialOpenIds(openIds);
          setEngineSessionKey((key) => key + 1);
          setReady(true);
        }
      } catch (cause: unknown) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause : new Error(String(cause)));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [builtinToolsEnabled, enabledKey, enabledPluginIds, installSelectionToolUi, mode]);

  const togglePluginId = useCallback((id: string) => {
    setEnabledPluginIdsState((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      if (setsEqual(previous, next)) return previous;
      return next;
    });
  }, []);

  const setBuiltinToolsEnabled = useCallback((enabled: boolean) => {
    setBuiltinToolsEnabledState((previous) => (previous === enabled ? previous : enabled));
  }, []);

  return {
    engine,
    ready,
    error,
    engineSessionKey,
    initialOpenIds,
    enabledPluginIds,
    builtinToolsEnabled,
    togglePluginId,
    setBuiltinToolsEnabled,
  };
}