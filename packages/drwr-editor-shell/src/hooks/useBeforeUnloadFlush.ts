import { useEffect } from "react";

import type { IDiagramEngine } from "@drwr/core";

/** Best-effort autosave flush when the user leaves the page. */
export function useBeforeUnloadFlush(engine: IDiagramEngine): void {
  useEffect(() => {
    const handleBeforeUnload = (): void => {
      void engine.flushAutosave();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [engine]);
}
