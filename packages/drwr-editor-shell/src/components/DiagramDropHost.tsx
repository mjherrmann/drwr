import { useCallback, useEffect, useRef } from "react";

import { screenToWorld, type Point } from "@drwr/core";
import { CODE_BLOCK_TYPE_ID } from "@drwr/plugin-shapes-content";
import { DiagramHost, useDiagramEngine } from "@drwr/react";

import {
  handleDiagramPaste,
  resolveInsertionPoint,
} from "./diagramPasteHandler";
import {
  computeImagePlacementPreview,
  computePlacementPreview,
  clearPlacementImagePreviewPayload,
  DRWR_NODE_TYPE_MIME,
  dataTransferHasFiles,
  dataTransferHasType,
  decodeImageNaturalSize,
  fileToDataUrl,
  firstDroppableFile,
  firstSupportedImageFile,
  getDragTypeId,
  handleImageFileDrop,
  handleShapeDrop,
  handleTextFileDrop,
  UNSUPPORTED_FILE_DROP_MESSAGE,
} from "./dropUtils";
import { useToast } from "../toast/ToastProvider";

export { DRWR_NODE_TYPE_MIME } from "./dropUtils";

/** How long a tracked pointer world position remains valid for Insertion_Point. */
const POINTER_TTL_MS = 2000;

export interface DiagramDropHostProps {
  readonly className?: string;
}

/**
 * Diagram canvas with HTML5 drop handling for shape toolbar items and filesystem
 * image / UTF-8 text files, plus paste routing for images / code blocks.
 */
export function DiagramDropHost({ className }: DiagramDropHostProps) {
  const engine = useDiagramEngine();
  const { showToast } = useToast();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastPointerWorldRef = useRef<{ point: Point; at: number } | null>(null);
  const imagePreviewRef = useRef<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);

  const clearPlacementPreview = useCallback(() => {
    clearPlacementImagePreviewPayload();
    engine.setPlacementPreview(null);
  }, [engine]);

  const trackPointerWorld = useCallback(
    (clientX: number, clientY: number) => {
      const host = hostRef.current;
      if (host === null) return;
      const rect = host.getBoundingClientRect();
      const screen = { x: clientX - rect.left, y: clientY - rect.top };
      const world = screenToWorld(screen, engine.documentStore.getDocument().viewport);
      lastPointerWorldRef.current = { point: world, at: performance.now() };
    },
    [engine],
  );

  const currentInsertionPoint = useCallback((): Point => {
    const host = hostRef.current;
    const tracked = lastPointerWorldRef.current;
    const fresh =
      tracked !== null && performance.now() - tracked.at <= POINTER_TTL_MS
        ? tracked.point
        : null;
    return resolveInsertionPoint(
      engine,
      fresh,
      host !== null
        ? { width: host.clientWidth, height: host.clientHeight }
        : undefined,
    );
  }, [engine]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      handleDiagramPaste({
        engine,
        event,
        insertionPoint: currentInsertionPoint(),
        onError: showToast,
      });
    };

    // Window-level like undo/redo — paste must work even when the host is not focused.
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [engine, currentInsertionPoint, showToast]);

  // If drop never fires (spurious dragleave cancelled the drop target), the
  // placement ghost would otherwise stick on the canvas as an unselectable shape.
  useEffect(() => {
    const onDragEnd = (): void => {
      imagePreviewRef.current = null;
      clearPlacementPreview();
    };
    window.addEventListener("dragend", onDragEnd);
    return () => window.removeEventListener("dragend", onDragEnd);
  }, [clearPlacementPreview]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    // Keep the host focusable for accessibility; paste itself is window-scoped.
    event.currentTarget.focus({ preventScroll: true });
    trackPointerWorld(event.clientX, event.clientY);
  }, [trackPointerWorld]);

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      trackPointerWorld(event.clientX, event.clientY);
    },
    [trackPointerWorld],
  );

  const onDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const dt = event.dataTransfer;
      // Prefer side-channel / text fallback — custom MIME is often missing from
      // `types` during dragover in WebKit, which would skip preventDefault and
      // make the browser reject the subsequent drop.
      const typeId = getDragTypeId(dt);
      const hasPalette =
        typeId !== "" || dataTransferHasType(dt, DRWR_NODE_TYPE_MIME);
      const hasFiles = dataTransferHasFiles(dt);
      if (!hasPalette && !hasFiles) return;

      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";

      const host = hostRef.current;
      if (host === null) return;

      const position = { clientX: event.clientX, clientY: event.clientY };

      if (hasFiles) {
        const file = firstSupportedImageFile(dt.files);
        if (file !== null) {
          const cached = imagePreviewRef.current;
          if (cached !== null) {
            engine.setPlacementPreview(
              computeImagePlacementPreview(
                engine,
                host,
                { width: cached.width, height: cached.height },
                position,
                cached.dataUrl,
              ),
            );
            return;
          }
          void fileToDataUrl(file)
            .then(async (dataUrl) => {
              const natural = await decodeImageNaturalSize(dataUrl);
              imagePreviewRef.current = {
                dataUrl,
                width: natural.width,
                height: natural.height,
              };
              if (hostRef.current === null) return;
              engine.setPlacementPreview(
                computeImagePlacementPreview(
                  engine,
                  hostRef.current,
                  natural,
                  position,
                  dataUrl,
                ),
              );
            })
            .catch(() => {
              engine.setPlacementPreview(null);
            });
          return;
        }
        // Files present but no supported image — code-block-sized ghost unless palette wins.
        if (!hasPalette) {
          const preview = computePlacementPreview(
            engine,
            host,
            CODE_BLOCK_TYPE_ID,
            position,
          );
          engine.setPlacementPreview(preview);
          return;
        }
      }

      if (hasPalette) {
        const preview = computePlacementPreview(engine, host, typeId, position);
        engine.setPlacementPreview(preview);
        return;
      }

      engine.setPlacementPreview(null);
    },
    [engine],
  );

  const onDragLeave = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const dt = event.dataTransfer;
      const typeId = getDragTypeId(dt);
      const hasPalette =
        typeId !== "" || dataTransferHasType(dt, DRWR_NODE_TYPE_MIME);
      if (!hasPalette && !dataTransferHasFiles(dt)) {
        return;
      }
      const host = hostRef.current;
      if (host === null) return;
      const related = event.relatedTarget;
      if (related instanceof Node && host.contains(related)) return;

      // Scene re-renders replace SVG under the cursor and fire spurious dragleave
      // with a null relatedTarget while the pointer is still inside the host.
      if (related === null) {
        const bounds = host.getBoundingClientRect();
        const { clientX, clientY } = event;
        if (
          clientX >= bounds.left &&
          clientX <= bounds.right &&
          clientY >= bounds.top &&
          clientY <= bounds.bottom
        ) {
          return;
        }
      }

      imagePreviewRef.current = null;
      clearPlacementPreview();
    },
    [clearPlacementPreview],
  );

  const onDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      const host = hostRef.current;
      if (host === null) return;

      event.preventDefault();

      const position = { clientX: event.clientX, clientY: event.clientY };
      const typeId = getDragTypeId(event.dataTransfer);
      const files = event.dataTransfer.files;
      const hasFiles = dataTransferHasFiles(event.dataTransfer);

      clearPlacementPreview();
      imagePreviewRef.current = null;

      if (hasFiles) {
        const droppable = await firstDroppableFile(files);
        if (droppable?.kind === "image") {
          await handleImageFileDrop(engine, host, droppable.file, position, {
            onError: showToast,
          });
          return;
        }
        if (droppable?.kind === "text") {
          await handleTextFileDrop(engine, host, droppable.file, position, {
            onError: showToast,
          });
          return;
        }
        if (typeId === "") {
          showToast(UNSUPPORTED_FILE_DROP_MESSAGE);
          return;
        }
      }

      await handleShapeDrop(engine, host, typeId, position);
    },
    [engine, clearPlacementPreview, showToast],
  );

  return (
    <div
      ref={hostRef}
      className={className}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(event) => {
        void onDrop(event);
      }}
      data-testid="diagram-drop-host"
    >
      <DiagramHost className="diagram-host-inner" />
    </div>
  );
}
