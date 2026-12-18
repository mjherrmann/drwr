import { useEffect, useState } from "react";

import type { DocumentId } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

export interface DocumentMetaState {
  readonly id: DocumentId;
  readonly name: string;
}

function readMeta(engine: ReturnType<typeof useDiagramEngine>): DocumentMetaState {
  const doc = engine.documentStore.getDocument();
  return { id: doc.id, name: doc.name };
}

/** Active document id and name; updates on `document:loaded` and `document:renamed`. */
export function useDocumentMeta(): DocumentMetaState {
  const engine = useDiagramEngine();
  const [meta, setMeta] = useState<DocumentMetaState>(() => readMeta(engine));

  useEffect(() => {
    const sync = (): void => {
      setMeta(readMeta(engine));
    };
    const events = ["document:loaded", "document:renamed"] as const;
    for (const event of events) {
      engine.eventBus.on(event, sync);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, sync);
      }
    };
  }, [engine]);

  return meta;
}
