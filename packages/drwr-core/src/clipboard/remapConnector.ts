/**
 * Remap a clipboard connector into the paste document: offset free ends / waypoints,
 * remap port ends when their nodes are in the paste set, otherwise convert orphan
 * ports to free world points (+ offset).
 */

import { freeEndpoint, isFreeEndpoint, isPortEndpoint, portEndpoint } from "../geometry";
import type { NodeRegistry } from "../plugins";
import { resolveEndpointWorld } from "../render/scene";
import type { IDocumentStore } from "../store";
import type { ConnectorRecord, EndpointRef, NodeId, Point } from "../types";

function offsetPoint(point: Point, offset: Point): Point {
  return { x: point.x + offset.x, y: point.y + offset.y };
}

function offsetWaypoints(waypoints: readonly Point[], offset: Point): readonly Point[] {
  return waypoints.map((point) => offsetPoint(point, offset));
}

function remapEndpoint(
  _store: IDocumentStore,
  nodeRegistry: NodeRegistry,
  endpoint: EndpointRef,
  idMap: ReadonlyMap<NodeId, NodeId>,
  offset: Point,
  sourceDocument: ReturnType<IDocumentStore["getDocument"]>,
): EndpointRef {
  if (isFreeEndpoint(endpoint)) {
    return freeEndpoint(offsetPoint(endpoint.position, offset));
  }
  const mapped = idMap.get(endpoint.nodeId);
  if (mapped !== undefined) {
    return portEndpoint(mapped, endpoint.portId);
  }
  const world = resolveEndpointWorld(sourceDocument, nodeRegistry, endpoint) ?? {
    x: 0,
    y: 0,
  };
  return freeEndpoint(offsetPoint(world, offset));
}

export function remapConnectorForPaste(
  store: IDocumentStore,
  nodeRegistry: NodeRegistry,
  connector: ConnectorRecord,
  idMap: ReadonlyMap<NodeId, NodeId>,
  offset: Point,
  zIndex: number,
  sourceDocument: ReturnType<IDocumentStore["getDocument"]>,
): ConnectorRecord {
  const remapped: ConnectorRecord = {
    ...connector,
    id: store.createConnectorId(),
    source: remapEndpoint(store, nodeRegistry, connector.source, idMap, offset, sourceDocument),
    target: remapEndpoint(store, nodeRegistry, connector.target, idMap, offset, sourceDocument),
    waypoints: offsetWaypoints(connector.waypoints, offset),
    zIndex,
    style: { ...connector.style },
  };
  if (connector.label !== undefined) {
    return { ...remapped, label: { ...connector.label } };
  }
  return remapped;
}

// re-export type narrow helper used by paste command
export { isPortEndpoint };
