import { useEffect, useState } from "react";

import { useDiagramEngine } from "../context/EngineContext";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const SAVED_DISPLAY_MS = 2000;

/** Autosave lifecycle state for UI indicators; updates on save start, success, and failure. */
export function useAutosaveStatus(): AutosaveStatus {
  const engine = useDiagramEngine();
  const [status, setStatus] = useState<AutosaveStatus>("idle");

  useEffect(() => {
    let savedTimer: ReturnType<typeof setTimeout> | null = null;

    const clearSavedTimer = (): void => {
      if (savedTimer !== null) {
        clearTimeout(savedTimer);
        savedTimer = null;
      }
    };

    const onSaveStarted = (): void => {
      clearSavedTimer();
      setStatus("saving");
    };

    const onSaved = (): void => {
      clearSavedTimer();
      setStatus("saved");
      savedTimer = setTimeout(() => {
        setStatus("idle");
        savedTimer = null;
      }, SAVED_DISPLAY_MS);
    };

    const onSaveFailed = (): void => {
      clearSavedTimer();
      setStatus("error");
    };

    engine.eventBus.on("document:saveStarted", onSaveStarted);
    engine.eventBus.on("document:saved", onSaved);
    engine.eventBus.on("document:saveFailed", onSaveFailed);

    return () => {
      clearSavedTimer();
      engine.eventBus.off("document:saveStarted", onSaveStarted);
      engine.eventBus.off("document:saved", onSaved);
      engine.eventBus.off("document:saveFailed", onSaveFailed);
    };
  }, [engine]);

  return status;
}
