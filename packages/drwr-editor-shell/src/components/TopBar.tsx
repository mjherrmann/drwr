import type { RenderBackendKind } from "@drwr/core";
import {
  createDeleteSelectionCommand,
  createRemoveConnectorCommand,
  createRemoveNodeCommand,
  unionTransformOverlayAabb,
  ViewportController,
} from "@drwr/core";
import {
  useAutosaveStatus,
  useDiagramEngine,
  useDocumentMeta,
  useGridSettings,
  useRenderBackendKind,
  useSelection,
  useViewport,
} from "@drwr/react";
import { useEffect, useRef, useState } from "react";

import { ExportImportMenu } from "./ExportImportMenu";
import { DiagramSearch } from "./DiagramSearch";
import { Select } from "./Select";
import { SettingsMenu } from "./SettingsMenu";
import { UndoRedoButtons } from "./UndoRedoButtons";
import { UiSlotHost } from "./uiSlots/UiSlotHost";
import { getEditorAuthBridge } from "../features/editorAuthBridge";
import { useToast } from "../toast/ToastProvider";
import "./TopBar.css";
const EMPTY_SELECTION = { nodeIds: [], connectorIds: [], groupIds: [] } as const;

/**
 * Top chrome bar: export/settings over the shapes column; diagram search at the
 * start of the diagram column; then a flat RHS control row — snap, icon
 * undo/redo, zoom, and render backend — all one height. Phone breakpoints also
 * show Fit / Delete light-edit actions. Share session lives on the document
 * tab row (trailing). Document defaults live in the RHS floating properties dock.
 */
export function TopBar() {
  const engine = useDiagramEngine();
  const { showToast } = useToast();
  const { id: documentId } = useDocumentMeta();
  const viewport = useViewport();
  const grid = useGridSettings();
  const backendKind = useRenderBackendKind();
  const autosaveStatus = useAutosaveStatus();
  const selection = useSelection();
  const zoomControlRef = useRef<HTMLSpanElement>(null);
  const auth = getEditorAuthBridge();
  const [signedIn, setSignedIn] = useState(() => auth?.isSignedIn() ?? false);

  useEffect(() => {
    if (auth === null) {
      return;
    }
    return auth.subscribe(({ isSignedIn: next }) => {
      setSignedIn(next);
    });
  }, [auth]);

  // useDocumentMeta re-renders on sheet switch; useViewport on wheel zoom.
  // When the active id matches the store, read zoom from the document so a
  // newly created sheet (default 100%) is not stuck on the previous sheet's %.
  const doc = engine.documentStore.getDocument();
  const zoom = doc.id === documentId ? doc.viewport.zoom : viewport.zoom;
  const zoomPercent = Math.round(zoom * 100);
  const atDefaultZoom = Math.abs(zoom - 1) < 1e-6;

  // Wheel over the % control zooms (wrapper, not the button — disabled buttons
  // do not receive wheel). Click still resets to 100%.
  useEffect(() => {
    const root = zoomControlRef.current;
    if (!root) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const controller = new ViewportController(engine);
      const host = document.querySelector<HTMLElement>('[data-testid="diagram-host"]');
      if (host === null || host.clientWidth <= 0 || host.clientHeight <= 0) {
        const { panX, panY, zoom: current } = engine.documentStore.getDocument().viewport;
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        controller.setPanZoom(panX, panY, current * factor);
        return;
      }
      controller.zoomAtWheel(
        { x: host.clientWidth / 2, y: host.clientHeight / 2 },
        event.deltaY,
      );
    };

    root.addEventListener("wheel", handleWheel, { passive: false });
    return () => root.removeEventListener("wheel", handleWheel);
  }, [engine]);
  let saveStatusLabel: string | null = null;
  if (autosaveStatus === "saving") {
    saveStatusLabel = "Saving…";
  } else if (autosaveStatus === "saved") {
    saveStatusLabel = "Saved";
  } else if (autosaveStatus === "error") {
    saveStatusLabel = "Save failed";
  }

  const selectionCount =
    selection.nodeIds.length + selection.connectorIds.length + selection.groupIds.length;

  function resetZoomTo100(): void {
    const controller = new ViewportController(engine);
    const host = document.querySelector<HTMLElement>('[data-testid="diagram-host"]');
    const { panX, panY } = engine.documentStore.getDocument().viewport;
    if (host === null) {
      controller.setPanZoom(panX, panY, 1);
      return;
    }

    const bounds = unionTransformOverlayAabb(engine.documentStore.getDocument().nodes);
    if (bounds.width <= 0 || bounds.height <= 0) {
      controller.setPanZoom(panX, panY, 1);
      return;
    }

    controller.centerWorldPointAtZoom(
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      host.clientWidth,
      host.clientHeight,
      1,
    );
  }

  function fitViewport(): void {
    const host = document.querySelector<HTMLElement>('[data-testid="diagram-host"]');
    if (host === null) return;
    const { clientWidth, clientHeight } = host;
    const documentNodes = engine.documentStore.getDocument().nodes;
    const selectedNodes = documentNodes.filter((node) => selection.nodeIds.includes(node.id));
    const nodesToFit =
      selectedNodes.length > 0
        ? selectedNodes
        : documentNodes;
    if (nodesToFit.length === 0) return;
    new ViewportController(engine).fitWorldRect(
      unionTransformOverlayAabb(nodesToFit),
      clientWidth,
      clientHeight,
    );
  }

  function deleteCurrentSelection(): void {
    const current = engine.getSelection();
    const leafTotal = current.nodeIds.length + current.connectorIds.length;
    const total = leafTotal + current.groupIds.length;
    if (total === 0) return;
    if (total === 1 && current.groupIds.length === 0) {
      if (current.connectorIds.length === 1 && current.nodeIds.length === 0) {
        engine.execute(
          createRemoveConnectorCommand(engine.documentStore, current.connectorIds[0]!),
        );
        return;
      }
      if (current.nodeIds.length === 1 && current.connectorIds.length === 0) {
        engine.execute(createRemoveNodeCommand(engine.documentStore, current.nodeIds[0]!, engine.pluginHost.nodeRegistry));
      }
      return;
    }
    engine.execute(createDeleteSelectionCommand(engine.documentStore, current, engine.pluginHost.nodeRegistry));
    engine.setSelection(EMPTY_SELECTION);
  }

  return (
    <header className="top-bar">
      <div className="top-bar__actions">
        <ExportImportMenu />
        <SettingsMenu />
        <UiSlotHost slot="topBar.actions" showToast={showToast} />
        <div className="phone-light-edit" role="group" aria-label="Phone light edit">
          <button
            type="button"
            className="phone-light-edit__button"
            aria-label="Fit"
            title="Fit selection or document"
            onClick={fitViewport}
          >
            Fit
          </button>
          {selectionCount > 0 ? (
            <button
              type="button"
              className="phone-light-edit__button"
              aria-label="Delete"
              title="Delete selection"
              onClick={deleteCurrentSelection}
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>
      <div className="top-bar__main">
        <DiagramSearch />
        <div className="top-bar__center">
          <UiSlotHost slot="topBar.center" showToast={showToast} />
        </div>
        <div className="top-bar__meta">
          {saveStatusLabel !== null ? (
            <span
              className={`top-bar__save-status top-bar__save-status--${autosaveStatus}`}
              aria-live="polite"
            >
              {saveStatusLabel}
            </span>
          ) : null}
          <div className="top-bar__controls" role="group" aria-label="View controls">
            <UndoRedoButtons />
            <label className="top-bar__snap">
              <input
                type="checkbox"
                checked={grid.snapEnabled}
                onChange={(event) => engine.setGridSnapEnabled(event.target.checked)}
                aria-label="Snap to grid"
              />
              <span aria-hidden="true">Snap</span>
            </label>
            <UiSlotHost slot="topBar.meta" showToast={showToast} />
            <span ref={zoomControlRef} className="top-bar__zoom">
              <button
                type="button"
                className="top-bar__control top-bar__zoom-reset"
                aria-label="Zoom"
                title={
                  atDefaultZoom
                    ? "Scroll to zoom"
                    : "Scroll to zoom · Click to reset to 100%"
                }
                disabled={atDefaultZoom}
                onClick={resetZoomTo100}
              >
                {zoomPercent}%
              </button>
            </span>
            <Select
              className="top-bar__control top-bar__backend-select"
              aria-label="Render backend"
              value={backendKind}
              onChange={(value) => engine.setRenderBackendKind(value as RenderBackendKind)}
            >
              <option value="svg">SVG</option>
              <option value="canvas2d">Canvas 2D</option>
            </Select>
            {signedIn && auth !== null ? (
              <button
                type="button"
                className="top-bar__control top-bar__auth"
                onClick={() => {
                  void auth.signOut();
                }}
              >
                Sign out
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
