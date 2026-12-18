import { useCallback, useEffect } from "react";

import {
  createBringConnectorForwardCommand,
  createBringConnectorToFrontCommand,
  createBringForwardCommand,
  createBringSelectionForwardCommand,
  createBringSelectionToFrontCommand,
  createBringToFrontCommand,
  createDeleteSelectionCommand,
  createDuplicateNodeCommand,
  createDuplicateSelectionCommand,
  createRemoveConnectorCommand,
  createRemoveNodeCommand,
  createSendBackwardCommand,
  createSendConnectorBackwardCommand,
  createSendConnectorToBackCommand,
  createSendSelectionBackwardCommand,
  createSendSelectionToBackCommand,
  createSendToBackCommand,
  defaultDuplicateOffset,
  duplicateSelectionConnectorIds,
  duplicateSelectionNodeIds,
  type ExecutionCommand,
} from "@drwr/core";
import {
  SAVE_AS_TEMPLATE_LABEL,
  isSaveAsTemplateEnabled,
  saveSelectionAsTemplate,
} from "@drwr/plugin-selection-groups";
import { useContextMenuRequest, useDiagramEngine, useSelection } from "@drwr/react";
import { PluginContextMenuItems } from "./PluginContextMenuItems";
import "./ShapeContextMenu.css";
const EMPTY_SELECTION = { nodeIds: [], connectorIds: [], groupIds: [] } as const;

/**
 * Right-click context menu for diagram nodes and connectors. Renders `null`
 * until a `contextmenu:requested` event opens it, then shows a fixed-position
 * menu at the request's client coordinates.
 *
 * When multiple shapes are selected, menu actions apply to the whole selection.
 * Plugins may append items via `contextMenuRegistry` with `menus: ["shape"]`.
 */
export function ShapeContextMenu() {
  const engine = useDiagramEngine();
  const { request, close } = useContextMenuRequest();
  const selection = useSelection();

  const run = useCallback(
    (command: ExecutionCommand | null): void => {
      if (command !== null) engine.execute(command);
      close();
    },
    [engine, close],
  );

  const isMultiNodeSelection = selection.nodeIds.length > 1;
  const topLayerCount =
    selection.nodeIds.length + selection.connectorIds.length + selection.groupIds.length;
  const useCompoundDelete = topLayerCount > 1 || selection.groupIds.length > 0;

  const duplicate = useCallback((): void => {
    if (request === null || request.kind !== "node") {
      close();
      return;
    }

    const store = engine.documentStore;
    const gridUnitPx = engine.getEffectiveGridUnit();
    const offset = defaultDuplicateOffset(gridUnitPx);

    if (isMultiNodeSelection) {
      const command = createDuplicateSelectionCommand(
        engine.pluginHost.nodeRegistry,
        store,
        selection.nodeIds,
        offset,
      );
      if (command !== null) {
        engine.execute(command);
        engine.setSelection({
          nodeIds: duplicateSelectionNodeIds(command),
          connectorIds: duplicateSelectionConnectorIds(command), groupIds: []
        });
      }
      close();
      return;
    }

    const command = createDuplicateNodeCommand(
      engine.pluginHost.nodeRegistry,
      store,
      request.nodeId,
      offset,
    );
    if (command !== null) {
      engine.execute(command);
      engine.setSelection({ nodeIds: [command.node.id], connectorIds: [], groupIds: [] });
    }
    close();
  }, [engine, request, close, isMultiNodeSelection, selection.nodeIds]);

  const deleteSelection = useCallback((): void => {
    if (useCompoundDelete) {
      engine.execute(createDeleteSelectionCommand(engine.documentStore, selection, engine.pluginHost.nodeRegistry));
      engine.setSelection(EMPTY_SELECTION);
      close();
      return;
    }

    if (request === null) {
      close();
      return;
    }

    if (request.kind === "connector") {
      run(createRemoveConnectorCommand(engine.documentStore, request.connectorId));
      return;
    }

    run(createRemoveNodeCommand(engine.documentStore, request.nodeId, engine.pluginHost.nodeRegistry));
  }, [engine, request, close, useCompoundDelete, run, selection]);

  const saveAsTemplate = useCallback((): void => {
    void (async () => {
      await saveSelectionAsTemplate(engine, selection);
      close();
    })();
  }, [engine, selection, close]);

  useEffect(() => {
    if (request === null) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };

    const onPointerDown = (event: PointerEvent): void => {
      // Clicks on menu label text hit a Text node, not an Element — walk up
      // from any Node so we don't close before the menuitem click runs.
      const target = event.target;
      if (target instanceof Node) {
        const element = target instanceof Element ? target : target.parentElement;
        if (element?.closest(".context-menu") !== null) return;
      }
      close();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [request, close]);

  if (request === null) return null;

  const store = engine.documentStore;
  const registry = engine.pluginHost.nodeRegistry;
  const canSaveAsTemplate = isSaveAsTemplateEnabled(
    selection,
    store.getDocument(),
  );

  const bringToFront = (): void => {
    if (request.kind === "connector") {
      run(createBringConnectorToFrontCommand(store, request.connectorId, registry));
      return;
    }
    run(
      isMultiNodeSelection
        ? createBringSelectionToFrontCommand(store, selection.nodeIds, registry)
        : createBringToFrontCommand(store, request.nodeId, registry),
    );
  };

  const bringForward = (): void => {
    if (request.kind === "connector") {
      run(createBringConnectorForwardCommand(store, request.connectorId, registry));
      return;
    }
    run(
      isMultiNodeSelection
        ? createBringSelectionForwardCommand(store, selection.nodeIds, registry)
        : createBringForwardCommand(store, request.nodeId, registry),
    );
  };

  const sendBackward = (): void => {
    if (request.kind === "connector") {
      run(createSendConnectorBackwardCommand(store, request.connectorId, registry));
      return;
    }
    run(
      isMultiNodeSelection
        ? createSendSelectionBackwardCommand(store, selection.nodeIds, registry)
        : createSendBackwardCommand(store, request.nodeId, registry),
    );
  };

  const sendToBack = (): void => {
    if (request.kind === "connector") {
      run(createSendConnectorToBackCommand(store, request.connectorId, registry));
      return;
    }
    run(
      isMultiNodeSelection
        ? createSendSelectionToBackCommand(store, selection.nodeIds, registry)
        : createSendToBackCommand(store, request.nodeId, registry),
    );
  };

  const showDuplicate = request.kind === "node";
  const pluginItems = engine.pluginHost.contextMenuRegistry.resolve("shape", {
    engine,
    target: {
      ...request,
      selection,
    },
  });

  return (
    <div
      className="context-menu"
      role="menu"
      style={{ position: "fixed", left: request.clientX, top: request.clientY }}
      onPointerDown={(event) => {
        // Keep menu interactions from being treated as outside clicks by the
        // document-level pointerdown closer (including clicks on label text).
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={bringToFront}
      >
        Bring to Front
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={bringForward}
      >
        Bring Forward
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={sendBackward}
      >
        Send Backward
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={sendToBack}
      >
        Send to Back
      </button>
      <div className="context-menu__separator" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={deleteSelection}
      >
        Delete
      </button>
      {showDuplicate ? (
        <button
          type="button"
          role="menuitem"
          className="context-menu__item"
          onClick={duplicate}
        >
          Duplicate
        </button>
      ) : null}
      {canSaveAsTemplate ? (
        <button
          type="button"
          role="menuitem"
          className="context-menu__item"
          onClick={saveAsTemplate}
        >
          {SAVE_AS_TEMPLATE_LABEL}
        </button>
      ) : null}
      <PluginContextMenuItems items={pluginItems} onClose={close} separatorBefore />
    </div>
  );
}
