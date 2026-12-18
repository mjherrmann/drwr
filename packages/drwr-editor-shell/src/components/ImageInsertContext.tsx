import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import type { NodeId, Point } from "@drwr/core";
import {
  createCreateImageNodeCommand,
  createSetImagePayloadCommand,
  getImagePayload,
} from "@drwr/plugin-shapes-content";
import { useDiagramEngine } from "@drwr/react";

import {
  buildImagePayloadFromFile,
  deletePreviousImageAsset,
} from "../features/diagramAssets";
import { resolveInsertionPoint } from "./diagramPasteHandler";
import { isSupportedImageFile } from "./dropUtils";
import { useToast } from "../toast/ToastProvider";

export interface ImageInsertApi {
  /** Open the OS file picker; insert a new Image_Node at `point` or viewport center. */
  readonly requestImageInsert: (point?: Point | null) => void;
  /** Open the OS file picker and assign the chosen file to an existing Image_Node. */
  readonly requestImageSelect: (nodeId: NodeId) => void;
}

const ImageInsertContext = createContext<ImageInsertApi | null>(null);

export function useImageInsert(): ImageInsertApi {
  const api = useContext(ImageInsertContext);
  if (api === null) {
    throw new Error("useImageInsert must be used within ImageInsertProvider");
  }
  return api;
}

type PendingAction =
  | { readonly kind: "insert"; readonly point: Point | null }
  | { readonly kind: "select"; readonly nodeId: NodeId };

/**
 * Owns the hidden file input. Opens on double-click of an Image_Node (assign)
 * or via `requestImageInsert` (create at insertion point).
 */
export function ImageInsertProvider({ children }: { readonly children: ReactNode }) {
  const engine = useDiagramEngine();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingAction | null>(null);

  const openPicker = useCallback((pending: PendingAction) => {
    pendingRef.current = pending;
    inputRef.current?.click();
  }, []);

  const requestImageInsert = useCallback(
    (point?: Point | null) => {
      openPicker({ kind: "insert", point: point ?? null });
    },
    [openPicker],
  );

  const requestImageSelect = useCallback(
    (nodeId: NodeId) => {
      openPicker({ kind: "select", nodeId });
    },
    [openPicker],
  );

  useEffect(() => {
    const onSelectRequested = (payload: { readonly nodeId: NodeId }): void => {
      openPicker({ kind: "select", nodeId: payload.nodeId });
    };
    engine.eventBus.on("image:selectRequested", onSelectRequested);
    return () => engine.eventBus.off("image:selectRequested", onSelectRequested);
  }, [engine, openPicker]);

  const onChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (file === undefined || pending === null) return;
      if (!isSupportedImageFile(file)) return;

      try {
        const payload = await buildImagePayloadFromFile(engine, file);
        const gridUnitPx = engine.getEffectiveGridUnit();

        if (pending.kind === "select") {
          const previous = getImagePayload(String(pending.nodeId));
          const command = createSetImagePayloadCommand(
            engine.documentStore,
            pending.nodeId,
            payload,
            undefined,
            { gridUnitPx },
          );
          engine.execute(command);
          void deletePreviousImageAsset(engine, previous);
          return;
        }

        const host = document.querySelector(".diagram-host") as HTMLElement | null;
        const insertionPoint = resolveInsertionPoint(
          engine,
          pending.point,
          host !== null
            ? { width: host.clientWidth, height: host.clientHeight }
            : undefined,
        );
        const command = createCreateImageNodeCommand(
          engine.pluginHost.nodeRegistry,
          engine.documentStore,
          insertionPoint,
          payload,
          undefined,
          { gridUnitPx },
        );
        engine.execute(command);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        showToast(message);
      }
    },
    [engine, showToast],
  );

  const api = useMemo(
    () => ({ requestImageInsert, requestImageSelect }),
    [requestImageInsert, requestImageSelect],
  );

  return (
    <ImageInsertContext.Provider value={api}>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        data-testid="insert-image-input"
        onChange={(event) => {
          void onChange(event);
        }}
      />
      {children}
    </ImageInsertContext.Provider>
  );
}
