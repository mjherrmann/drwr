import { useCallback, useEffect, useState } from "react";

import type { LabelEditRequestedPayload } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface LabelEditRequestState {
  readonly request: LabelEditRequestedPayload | null;
  readonly close: () => void;
}

/**
 * Subscribe to `label:editRequested` and expose the active request plus a
 * `close()` that clears local state only (no bus emit, no document mutation).
 * A new emit while open replaces the previous request (latest wins).
 *
 * Sets `labelEditTarget` synchronously on emit/close so the canvas label is
 * suppressed before the DOM editor paints (avoids doubled glyphs while typing).
 */
export function useLabelEditRequest(): LabelEditRequestState {
  const engine = useDiagramEngine();
  const [request, setRequest] = useState<LabelEditRequestedPayload | null>(null);

  useEffect(() => {
    const handler = (payload: LabelEditRequestedPayload): void => {
      engine.setLabelEditTarget(payload.target);
      setRequest(payload);
    };
    engine.eventBus.on("label:editRequested", handler);
    return () => {
      engine.eventBus.off("label:editRequested", handler);
      engine.setLabelEditTarget(null);
    };
  }, [engine]);

  const close = useCallback((): void => {
    engine.setLabelEditTarget(null);
    setRequest(null);
  }, [engine]);

  return { request, close };
}
