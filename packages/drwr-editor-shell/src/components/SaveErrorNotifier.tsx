import { useEffect } from "react";

import { useDiagramEngine } from "@drwr/react";

import { useToast } from "../toast/ToastProvider";
import { saveErrorMessage } from "../utils/importErrorMessage";

/** Shows a toast when autosave fails (e.g. IndexedDB quota exceeded). */
export function SaveErrorNotifier() {
  const engine = useDiagramEngine();
  const { showToast } = useToast();

  useEffect(() => {
    const onSaveFailed = (payload: { error: unknown }): void => {
      showToast(saveErrorMessage(payload.error));
    };

    engine.eventBus.on("document:saveFailed", onSaveFailed);
    return () => {
      engine.eventBus.off("document:saveFailed", onSaveFailed);
    };
  }, [engine, showToast]);

  return null;
}
