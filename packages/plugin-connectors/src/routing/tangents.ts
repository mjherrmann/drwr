/**
 * Endpoint tangent resolution for bezier routing.
 *
 * A connector endpoint's outward tangent is the port normal in world space, which
 * rotates and scales with the attached node (Requirement 1.13, 6.4). When the
 * endpoint has no resolvable port (unregistered type or center anchor), the
 * tangent falls back to the straight-line direction away from the endpoint so a
 * bezier still bows sensibly.
 */

import {
  isPortEndpoint,
  resolvePortWorldFromRegistry,
  type EndpointRef,
  type NodeRecord,
  type NodeRegistry,
  type Point,
  type RoutingContext,
} from "@drwr/core";

import { normalize, subtract } from "./vectors";

/** Outward, unit-length tangents at the source and target endpoints (world space). */
export interface EndpointTangents {
  readonly source: Point;
  readonly target: Point;
}

function findNode(ctx: RoutingContext, endpoint: EndpointRef): NodeRecord | undefined {
  if (!isPortEndpoint(endpoint)) return undefined;
  return ctx.document.nodes.find((node) => node.id === endpoint.nodeId);
}

function portTangent(
  nodeRegistry: NodeRegistry | undefined,
  node: NodeRecord | undefined,
  endpoint: EndpointRef,
): Point | null {
  if (
    node === undefined ||
    !isPortEndpoint(endpoint) ||
    endpoint.portId === undefined ||
    nodeRegistry === undefined
  ) {
    return null;
  }
  try {
    if (nodeRegistry.get(node.type) === undefined) return null;
    return normalize(resolvePortWorldFromRegistry(nodeRegistry, node, endpoint.portId).tangent);
  } catch {
    return null;
  }
}

/**
 * Port-only outward tangents (null when the endpoint has no resolvable port).
 * Used by orthogonal exit stubs so missing ports fall back to no-stub expand.
 */
export function resolvePortOutwardTangents(ctx: RoutingContext): {
  readonly source: Point | null;
  readonly target: Point | null;
} {
  return {
    source: portTangent(
      ctx.nodeRegistry,
      findNode(ctx, ctx.connector.source),
      ctx.connector.source,
    ),
    target: portTangent(
      ctx.nodeRegistry,
      findNode(ctx, ctx.connector.target),
      ctx.connector.target,
    ),
  };
}

export function resolveConnectorTangents(ctx: RoutingContext): EndpointTangents {
  const lineDir = normalize(subtract(ctx.targetPoint, ctx.sourcePoint), { x: 1, y: 0 });
  const ports = resolvePortOutwardTangents(ctx);

  const source = ports.source ?? lineDir;
  const target =
    ports.target ?? normalize(subtract(ctx.sourcePoint, ctx.targetPoint), { x: -1, y: 0 });

  return { source, target };
}
