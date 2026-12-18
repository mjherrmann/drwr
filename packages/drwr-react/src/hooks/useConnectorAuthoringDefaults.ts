import { useCallback, useEffect, useState } from "react";

import type { ConnectorAuthoringDefaults } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface UseConnectorAuthoringDefaultsResult extends ConnectorAuthoringDefaults {
  readonly setConnectorAuthoringDefaults: (
    patch: Partial<Pick<ConnectorAuthoringDefaults, "routing" | "arrowEnd" | "arrowStart">>,
  ) => void;
}

export function useConnectorAuthoringDefaults(): UseConnectorAuthoringDefaultsResult {
  const engine = useDiagramEngine();
  const [defaults, setDefaults] = useState<ConnectorAuthoringDefaults>(() =>
    engine.getConnectorAuthoringDefaults(),
  );

  useEffect(() => {
    const sync = (payload: { defaults: ConnectorAuthoringDefaults }): void => {
      setDefaults(payload.defaults);
    };
    engine.eventBus.on("connectorDefaults:changed", sync);
    return () => {
      engine.eventBus.off("connectorDefaults:changed", sync);
    };
  }, [engine]);

  const setConnectorAuthoringDefaults = useCallback(
    (patch: Partial<Pick<ConnectorAuthoringDefaults, "routing" | "arrowEnd" | "arrowStart">>) => {
      engine.setConnectorAuthoringDefaults(patch);
    },
    [engine],
  );

  return { ...defaults, setConnectorAuthoringDefaults };
}
