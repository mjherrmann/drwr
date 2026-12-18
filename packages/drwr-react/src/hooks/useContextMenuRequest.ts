import { useCallback, useEffect, useState } from "react";

import type { ContextMenuRequestedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface ContextMenuRequestState {
  readonly request: ContextMenuRequestedPayload | null;
  readonly close: () => void;
}

/**
 * Subscribe to `contextmenu:requested` and expose the active request plus a
 * `close()` that clears local state only (no bus emit, no document mutation).
 * A new emit while open replaces the previous request (latest wins).
 * `contextmenu:dismissed` clears the request (e.g. outside click / UI dismiss).
 * Mirrors the `useSelection` subscription pattern.
 */
export function useContextMenuRequest(): ContextMenuRequestState {
  const engine = useDiagramEngine();
  const [request, setRequest] = useState<ContextMenuRequestedPayload | null>(null);

  useEffect(() => {
    const onRequested = (payload: ContextMenuRequestedPayload): void => {
      setRequest(payload);
    };
    const onDismissed = (): void => {
      setRequest(null);
    };
    engine.eventBus.on("contextmenu:requested", onRequested);
    engine.eventBus.on("contextmenu:dismissed", onDismissed);
    return () => {
      engine.eventBus.off("contextmenu:requested", onRequested);
      engine.eventBus.off("contextmenu:dismissed", onDismissed);
    };
  }, [engine]);

  const close = useCallback((): void => {
    setRequest(null);
  }, []);

  return { request, close };
}
