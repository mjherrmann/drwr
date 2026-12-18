import { useEffect } from "react";

import {
  createDeleteSelectionCommand,
  createRemoveConnectorCommand,
  createRemoveNodeCommand,
  type IDiagramEngine,
} from "@drwr/core";

import { matchShortcutAction } from "./matchKeyboardEvent";
import {
  isTextInputTarget,
  type DiagramKeyboardShortcutsOptions,
} from "./useDiagramKeyboardShortcuts";

const EMPTY_SELECTION = { nodeIds: [], connectorIds: [], groupIds: [] } as const;

/**
 * Editor-wide delete keyboard shortcut.
 *
 * Delete / Backspace removes the single selected leaf via remove commands, or
 * all selected top-layer units (nodes, connectors, and/or groups) via
 * {@link createDeleteSelectionCommand}. No-op for empty selection and inside
 * text inputs.
 */
export function useDiagramDeleteShortcut(
  engine: IDiagramEngine,
  options: DiagramKeyboardShortcutsOptions = {},
): void {
  const { target, disabled = false } = options;

  useEffect(() => {
    if (disabled) return;
    const listenerTarget: EventTarget = target ?? window;

    const handleKeyDown = (event: Event): void => {
      const e = event as KeyboardEvent;
      if (isTextInputTarget(e.target)) return;
      if (matchShortcutAction(e) !== "delete") return;

      const selection = engine.getSelection();
      const leafTotal = selection.nodeIds.length + selection.connectorIds.length;
      const total = leafTotal + selection.groupIds.length;
      if (total === 0) return;

      e.preventDefault();

      if (total === 1 && selection.groupIds.length === 0) {
        if (selection.connectorIds.length === 1 && selection.nodeIds.length === 0) {
          engine.execute(
            createRemoveConnectorCommand(engine.documentStore, selection.connectorIds[0]!),
          );
          return;
        }
        if (selection.nodeIds.length === 1 && selection.connectorIds.length === 0) {
          engine.execute(createRemoveNodeCommand(engine.documentStore, selection.nodeIds[0]!, engine.pluginHost.nodeRegistry));
        }
        return;
      }

      engine.execute(createDeleteSelectionCommand(engine.documentStore, selection, engine.pluginHost.nodeRegistry));
      engine.setSelection(EMPTY_SELECTION);
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    return () => listenerTarget.removeEventListener("keydown", handleKeyDown);
  }, [engine, target, disabled]);
}
