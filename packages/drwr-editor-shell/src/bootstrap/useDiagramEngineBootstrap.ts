import { useEffect, useRef, useState } from "react";

import { type DiagramEngine, type DocumentId } from "@drwr/core";

import { trackEvent } from "../analytics";
import { createPersistedDiagramEngine } from "./createDiagramEngine";
import { readDiagramIdFromLocation } from "./diagramRoute";
import { readLastDocumentId, writeLastDocumentId } from "./lastDocumentPointer";
import { readOpenDocumentIds, writeOpenDocumentIds } from "./openDocumentSet";

export interface DiagramEngineBootstrapOptions {
  readonly dbName?: string;
}

export interface DiagramEngineBootstrapResult {
  readonly engine: DiagramEngine | null;
  readonly ready: boolean;
  readonly error: Error | null;
  /** Open set restored during bootstrap (for OpenDocumentSetProvider). */
  readonly initialOpenIds: readonly DocumentId[];
}

export type { CreateDiagramEngineOptions } from "./createDiagramEngine";
export { createDiagramEngine, createPersistedDiagramEngine } from "./createDiagramEngine";

export interface BootstrapDiagramEngineResult {
  readonly openIds: readonly DocumentId[];
}

/** Load or create the initial document and restore the open document set. */
export async function bootstrapDiagramEngine(
  engine: DiagramEngine,
): Promise<BootstrapDiagramEngineResult> {
  const docs = await engine.listDocuments();
  const libraryIds = new Set(docs.map((entry) => entry.id));

  if (docs.length === 0) {
    await engine.createDocument({ name: "Untitled" });
    trackEvent("diagram_created", { source: "bootstrap" });
    const id = engine.documentStore.getDocument().id;
    const openIds = [id] as const;
    writeOpenDocumentIds(openIds);
    writeLastDocumentId(id);
    return { openIds };
  }

  const storedOpen = readOpenDocumentIds().filter((id) => libraryIds.has(id));
  const fromUrl = readDiagramIdFromLocation();
  const urlTarget =
    fromUrl !== null && libraryIds.has(fromUrl as DocumentId)
      ? (fromUrl as DocumentId)
      : null;

  let openIds: readonly DocumentId[];
  let target: DocumentId;

  if (urlTarget !== null) {
    target = urlTarget;
    openIds = storedOpen.includes(urlTarget)
      ? storedOpen
      : ([urlTarget, ...storedOpen] as DocumentId[]);
  } else if (storedOpen.length > 0) {
    openIds = storedOpen;
    const pointer = readLastDocumentId();
    target =
      pointer !== null && openIds.includes(pointer) ? pointer : openIds[0]!;
  } else {
    const pointer = readLastDocumentId();
    target =
      pointer !== null && libraryIds.has(pointer) ? pointer : docs[0]!.id;
    openIds = [target];
  }

  await engine.loadDocument(target);
  writeOpenDocumentIds(openIds);
  writeLastDocumentId(engine.documentStore.getDocument().id);
  return { openIds };
}

export function useDiagramEngineBootstrap(
  options?: DiagramEngineBootstrapOptions,
): DiagramEngineBootstrapResult {
  const engineRef = useRef<DiagramEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = createPersistedDiagramEngine(options?.dbName);
  }

  const bootstrapPromiseRef = useRef<Promise<BootstrapDiagramEngineResult> | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [initialOpenIds, setInitialOpenIds] = useState<readonly DocumentId[]>([]);

  useEffect(() => {
    if (bootstrapPromiseRef.current === null) {
      bootstrapPromiseRef.current = bootstrapDiagramEngine(engineRef.current!);
    }

    let cancelled = false;
    void bootstrapPromiseRef.current
      .then((result) => {
        if (!cancelled) {
          setInitialOpenIds(result.openIds);
          setReady(true);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { engine: engineRef.current, ready, error, initialOpenIds };
}
