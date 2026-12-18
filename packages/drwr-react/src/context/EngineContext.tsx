import { createContext, useContext, type ReactNode } from "react";

import { DiagramEngine, type DiagramEngineOptions } from "@drwr/core";

const EngineContext = createContext<DiagramEngine | null>(null);

export interface EngineProviderProps {
  readonly engine?: DiagramEngine;
  readonly options?: DiagramEngineOptions;
  readonly children: ReactNode;
}

export function EngineProvider({ engine, options, children }: EngineProviderProps) {
  const value = engine ?? new DiagramEngine(options);
  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
}

export function useDiagramEngine(): DiagramEngine {
  const engine = useContext(EngineContext);
  if (engine === null) {
    throw new Error("useDiagramEngine failed: component is not wrapped in EngineProvider");
  }
  return engine;
}
