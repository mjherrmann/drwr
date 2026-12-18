import { useEffect, useState } from "react";

import type { DocumentId, DocumentMeta } from "@drwr/core";

import { useDiagramEngine } from "../context/EngineContext";

/** Stored document list; refreshed on mount and on `document:listChanged` / `document:loaded`. */
export function useDocumentList(): readonly DocumentMeta[] {
  const engine = useDiagramEngine();
  const [documents, setDocuments] = useState<readonly DocumentMeta[]>([]);

  useEffect(() => {
    let cancelled = false;

    const refresh = async (): Promise<void> => {
      try {
        const list = await engine.listDocuments();
        if (!cancelled) {
          setDocuments(list);
        }
      } catch {
        // Repository may be absent in memory-only engines; keep the last list.
      }
    };

    const onChange = (): void => {
      void refresh();
    };

    const onRenamed = (payload: { readonly documentId: DocumentId; readonly name: string }): void => {
      setDocuments((current) =>
        current.map((doc) =>
          doc.id === payload.documentId ? { ...doc, name: payload.name } : doc,
        ),
      );
    };

    void refresh();

    const events = ["document:listChanged", "document:loaded"] as const;
    for (const event of events) {
      engine.eventBus.on(event, onChange);
    }
    engine.eventBus.on("document:renamed", onRenamed);
    return () => {
      cancelled = true;
      for (const event of events) {
        engine.eventBus.off(event, onChange);
      }
      engine.eventBus.off("document:renamed", onRenamed);
    };
  }, [engine]);

  return documents;
}
