/**
 * Resolves which nodes and connectors are included for a given export scope.
 */

import { endpointNodeId } from "../geometry/endpoints";
import type { SelectionState } from "../engine/types";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  NodeId,
  NodeRecord,
} from "../types";
import type { ExportScope } from "./types";

export interface ExportScopeResult {
  readonly nodes: readonly NodeRecord[];
  readonly connectors: readonly ConnectorRecord[];
}

function connectorIncludedInSelection(
  connector: ConnectorRecord,
  exportNodeIds: ReadonlySet<NodeId>,
  selectedConnectorIds: ReadonlySet<ConnectorId>,
): boolean {
  if (selectedConnectorIds.has(connector.id)) {
    return true;
  }
  const sourceId = endpointNodeId(connector.source);
  const targetId = endpointNodeId(connector.target);
  // Free-free: only when explicitly selected (handled above).
  if (sourceId === undefined && targetId === undefined) {
    return false;
  }
  if (sourceId !== undefined && !exportNodeIds.has(sourceId)) return false;
  if (targetId !== undefined && !exportNodeIds.has(targetId)) return false;
  return true;
}

/**
 * Filter document nodes and connectors for `scope`.
 *
 * - `full`: all nodes and connectors.
 * - `selection`: selected nodes; connectors when selected or both endpoints are selected.
 */
export function resolveExportScope(
  document: DiagramDocument,
  selection: SelectionState,
  scope: ExportScope,
): ExportScopeResult {
  if (scope === "full") {
    return { nodes: document.nodes, connectors: document.connectors };
  }

  const exportNodeIds = new Set(selection.nodeIds);
  const selectedConnectorIds = new Set(selection.connectorIds);
  const nodes = document.nodes.filter((node) => exportNodeIds.has(node.id));
  const connectors = document.connectors.filter((connector) =>
    connectorIncludedInSelection(connector, exportNodeIds, selectedConnectorIds),
  );
  return { nodes, connectors };
}
