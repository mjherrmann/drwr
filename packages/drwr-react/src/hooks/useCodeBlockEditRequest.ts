import { useCallback, useEffect, useState } from "react";

import type { CodeBlockEditRequestedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface CodeBlockEditRequestState {
  readonly request: CodeBlockEditRequestedPayload | null;
  readonly close: () => void;
}

/**
 * Subscribe to `code-block:editRequested` and expose the active request plus a
 * `close()` that clears local state only (no bus emit, no document mutation).
 * A new emit while open replaces the previous request (latest wins).
 */
export function useCodeBlockEditRequest(): CodeBlockEditRequestState {
  const engine = useDiagramEngine();
  const [request, setRequest] = useState<CodeBlockEditRequestedPayload | null>(null);

  useEffect(() => {
    const handler = (payload: CodeBlockEditRequestedPayload): void => {
      setRequest(payload);
    };
    engine.eventBus.on("code-block:editRequested", handler);
    return () => engine.eventBus.off("code-block:editRequested", handler);
  }, [engine]);

  useEffect(() => {
    engine.setCodeBlockEditTarget(request?.nodeId ?? null);
    return () => engine.setCodeBlockEditTarget(null);
  }, [engine, request]);

  const close = useCallback((): void => {
    setRequest(null);
  }, []);

  return { request, close };
}
