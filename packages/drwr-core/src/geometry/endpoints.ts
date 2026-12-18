/**
 * Connector endpoint helpers — port vs free discrimination, equality, factories.
 */

import type {
  EndpointRef,
  FreeEndpointRef,
  NodeId,
  Point,
  PortEndpointRef,
} from "../types";

export function isPortEndpoint(endpoint: EndpointRef): endpoint is PortEndpointRef {
  return endpoint.kind === "port";
}

export function isFreeEndpoint(endpoint: EndpointRef): endpoint is FreeEndpointRef {
  return endpoint.kind === "free";
}

export function portEndpoint(nodeId: NodeId, portId?: string): PortEndpointRef {
  return portId === undefined
    ? { kind: "port" as const, nodeId }
    : { kind: "port" as const, nodeId, portId };
}

export function freeEndpoint(position: Point): FreeEndpointRef {
  return { kind: "free", position: { x: position.x, y: position.y } };
}

export function endpointRefsEqual(a: EndpointRef, b: EndpointRef): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "free" && b.kind === "free") {
    return a.position.x === b.position.x && a.position.y === b.position.y;
  }
  if (a.kind === "port" && b.kind === "port") {
    return a.nodeId === b.nodeId && a.portId === b.portId;
  }
  return false;
}

/** True when two resolved line ends are the same port or the same free point. */
export function lineEndpointsEquivalent(a: EndpointRef, b: EndpointRef): boolean {
  return endpointRefsEqual(a, b);
}

/** Node id for a port endpoint; undefined for free. */
export function endpointNodeId(endpoint: EndpointRef): NodeId | undefined {
  return endpoint.kind === "port" ? endpoint.nodeId : undefined;
}

/** True when a port endpoint references `nodeId`. */
export function endpointAttachesToNode(endpoint: EndpointRef, nodeId: NodeId): boolean {
  return endpoint.kind === "port" && endpoint.nodeId === nodeId;
}
