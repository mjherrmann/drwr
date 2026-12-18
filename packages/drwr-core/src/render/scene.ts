/**
 * Shared scene-pass helpers used by both render surfaces.
 *
 * Nodes and connectors share one `zIndex` space and draw interleaved in
 * ascending order (ties: connectors before nodes, then document insertion
 * index). Connector endpoints resolve via Port_Resolve (definition + outline
 * projection) without consulting the Port_Offer_Set; unknown ports fall back
 * to the node center.
 */

import { mapLocalToWorld } from "../geometry";
import type { NodeRegistry, RoutingContext } from "../plugins";
import { resolvePortWorldFromRegistry } from "../ports";
import type { ConnectorRecord, DiagramDocument, EndpointRef, NodeRecord, Point } from "../types";

/** A drawable scene element with its stack rank for paint / hit ordering. */
export type SceneDrawItem =
  | { readonly kind: "node"; readonly node: NodeRecord; readonly zIndex: number; readonly index: number }
  | {
      readonly kind: "connector";
      readonly connector: ConnectorRecord;
      readonly zIndex: number;
      readonly index: number;
    };

/**
 * Compare two scene items for ascending paint order (lowest first).
 * Equal z: connectors before nodes so shapes sit above lines at the same rank;
 * then document insertion index.
 */
export function compareSceneDrawItems(a: SceneDrawItem, b: SceneDrawItem): number {
  if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex;
  const aKind = a.kind === "node" ? 1 : 0;
  const bKind = b.kind === "node" ? 1 : 0;
  if (aKind !== bKind) return aKind - bKind;
  return a.index - b.index;
}

/** Nodes and connectors in ascending draw order. */
export function sortedSceneItemsForRender(document: DiagramDocument): readonly SceneDrawItem[] {
  const items: SceneDrawItem[] = [
    ...document.connectors.map(
      (connector, index): SceneDrawItem => ({
        kind: "connector",
        connector,
        zIndex: connector.zIndex,
        index,
      }),
    ),
    ...document.nodes.map(
      (node, index): SceneDrawItem => ({
        kind: "node",
        node,
        zIndex: node.zIndex,
        index,
      }),
    ),
  ];
  return items.sort(compareSceneDrawItems);
}

/** Nodes in draw order: ascending zIndex, stable by document (insertion) order. */
export function sortedNodesForRender(document: DiagramDocument): readonly NodeRecord[] {
  return [...document.nodes].sort((a, b) => a.zIndex - b.zIndex);
}

export function resolvePortAttachmentLocal(
  nodeRegistry: NodeRegistry,
  node: NodeRecord,
  markerLocal: Point,
): Point {
  const typeDef = nodeRegistry.get(node.type);
  return typeDef?.projectPortAttachment?.(node, markerLocal) ?? markerLocal;
}

export function resolvePortAttachmentWorld(
  nodeRegistry: NodeRegistry,
  node: NodeRecord,
  markerLocal: Point,
): Point {
  return mapLocalToWorld(resolvePortAttachmentLocal(nodeRegistry, node, markerLocal), node);
}

export function resolveEndpointWorld(
  document: DiagramDocument,
  nodeRegistry: NodeRegistry,
  endpoint: EndpointRef,
): Point | null {
  if (endpoint.kind === "free") {
    return { x: endpoint.position.x, y: endpoint.position.y };
  }
  const node = document.nodes.find((candidate) => candidate.id === endpoint.nodeId);
  if (node === undefined) return null;
  const center = mapLocalToWorld(
    { x: node.bounds.width / 2, y: node.bounds.height / 2 },
    node,
  );
  if (endpoint.portId === undefined) return center;
  if (nodeRegistry.get(node.type) === undefined) return center;
  try {
    // Resolve path only — no offer-set dependency (routing / load / reconnect).
    return resolvePortWorldFromRegistry(nodeRegistry, node, endpoint.portId).position;
  } catch {
    return center;
  }
}

export function buildRoutingContext(
  document: DiagramDocument,
  nodeRegistry: NodeRegistry,
  connector: ConnectorRecord,
): RoutingContext | null {
  const sourcePoint = resolveEndpointWorld(document, nodeRegistry, connector.source);
  const targetPoint = resolveEndpointWorld(document, nodeRegistry, connector.target);
  if (sourcePoint === null || targetPoint === null) return null;
  return { connector, document, sourcePoint, targetPoint, nodeRegistry };
}
