/**
 * Build a Selection_Clipboard_Payload from the current document selection.
 */

import type { SelectionState } from "../engine/types";
import { resolveExportScope } from "../export/exportScope";
import type { NodeRegistry } from "../plugins/types";
import type { ConnectorRecord, DiagramDocument, NodeRecord } from "../types";
import {
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardNodeEntry,
  type SelectionClipboardPayload,
} from "./types";

function deepCopyNode(node: NodeRecord): NodeRecord {
  return structuredClone(node);
}

function deepCopyConnector(connector: ConnectorRecord): ConnectorRecord {
  return structuredClone(connector);
}

function serializeAdapterPayload(
  nodeRegistry: NodeRegistry,
  node: NodeRecord,
): unknown {
  const def = nodeRegistry.get(node.type);
  if (def === undefined) {
    return {};
  }
  return structuredClone(def.renderers.json.serialize(node));
}

/**
 * Snapshot selected nodes/connectors for the system clipboard.
 * Membership matches `resolveExportScope(..., "selection")`.
 * Returns `null` when the export scope is empty.
 */
export function buildSelectionClipboardPayload(
  nodeRegistry: NodeRegistry,
  document: DiagramDocument,
  selection: SelectionState,
): SelectionClipboardPayload | null {
  const scope = resolveExportScope(document, selection, "selection");
  if (scope.nodes.length === 0 && scope.connectors.length === 0) {
    return null;
  }

  const nodes: SelectionClipboardNodeEntry[] = scope.nodes.map((node) => ({
    node: deepCopyNode(node),
    adapterPayload: serializeAdapterPayload(nodeRegistry, node),
  }));

  const connectors = scope.connectors.map(deepCopyConnector);

  return {
    version: SELECTION_CLIPBOARD_VERSION,
    nodes,
    connectors,
  };
}
