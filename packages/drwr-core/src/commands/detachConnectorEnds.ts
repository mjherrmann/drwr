/**
 * Detach connector port ends that reference deleted nodes into free world points.
 */

import { freeEndpoint } from "../geometry/endpoints";
import type { NodeRegistry } from "../plugins";
import { resolveEndpointWorld } from "../render/scene";
import type { IDocumentStore } from "../store";
import type { ConnectorId, ConnectorRecord, EndpointRef, NodeId, Point } from "../types";

export type ConnectorDetachPatch = {
  readonly previous: ConnectorRecord;
  readonly next: ConnectorRecord;
};

function freeAt(
  document: ReturnType<IDocumentStore["getDocument"]>,
  nodeRegistry: NodeRegistry,
  endpoint: EndpointRef,
  fallback: Point,
): EndpointRef {
  const world = resolveEndpointWorld(document, nodeRegistry, endpoint);
  return freeEndpoint(world ?? fallback);
}

/**
 * For connectors that remain in the document, convert port ends on `deletedNodeIds`
 * to free endpoints at their last attachment world positions.
 */
export function buildConnectorDetachPatches(
  store: IDocumentStore,
  nodeRegistry: NodeRegistry,
  deletedNodeIds: ReadonlySet<NodeId>,
  /** Connector ids that will be removed entirely (skip detach). */
  removedConnectorIds: ReadonlySet<ConnectorId> = new Set(),
): readonly ConnectorDetachPatch[] {
  const document = store.getDocument();
  const patches: ConnectorDetachPatch[] = [];

  for (const connector of document.connectors) {
    if (removedConnectorIds.has(connector.id)) continue;

    const sourceOnDeleted =
      connector.source.kind === "port" && deletedNodeIds.has(connector.source.nodeId);
    const targetOnDeleted =
      connector.target.kind === "port" && deletedNodeIds.has(connector.target.nodeId);

    if (!sourceOnDeleted && !targetOnDeleted) continue;

    const fallback = { x: 0, y: 0 };
    const source = sourceOnDeleted
      ? freeAt(document, nodeRegistry, connector.source, fallback)
      : connector.source;
    const target = targetOnDeleted
      ? freeAt(document, nodeRegistry, connector.target, fallback)
      : connector.target;

    patches.push({
      previous: connector,
      next: { ...connector, source, target },
    });
  }

  return patches;
}

/**
 * Collect connectors that have at least one port endpoint on any of the
 * `deletedNodeIds`. These connectors will be removed along with the nodes
 * (orphan cleanup). Excludes connectors already in `excludeConnectorIds`.
 */
export function collectAttachedConnectors(
  store: IDocumentStore,
  deletedNodeIds: ReadonlySet<NodeId>,
  excludeConnectorIds: ReadonlySet<ConnectorId> = new Set(),
): readonly ConnectorRecord[] {
  const document = store.getDocument();
  const attached: ConnectorRecord[] = [];

  for (const connector of document.connectors) {
    if (excludeConnectorIds.has(connector.id)) continue;
    const sourceOnDeleted =
      connector.source.kind === "port" && deletedNodeIds.has(connector.source.nodeId);
    const targetOnDeleted =
      connector.target.kind === "port" && deletedNodeIds.has(connector.target.nodeId);
    if (sourceOnDeleted || targetOnDeleted) {
      attached.push(connector);
    }
  }

  return attached;
}
