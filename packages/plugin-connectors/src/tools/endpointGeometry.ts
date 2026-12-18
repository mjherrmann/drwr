/**
 * Endpoint marker hit-testing for selected-connector reconnect drag.
 */

import {
  buildRoutingContext,
  CONNECTOR_HANDLE_HIT_MIN_PX,
  endpointRefsEqual,
  resolvePortWorldFromRegistry,
  SELECT_TOOL_ID,
  type ConnectorId,
  type ConnectorRecord,
  type EndpointRef,
  type Point,
  type ToolContext,
} from "@drwr/core";

/** Screen-px draw / base hit radius for endpoint markers (visual size). */
export const ENDPOINT_HANDLE_RADIUS = 6;

/** Screen-px hit radius for endpoint grabs (≥ touch minimum). */
export function endpointHitScreenRadius(): number {
  return Math.max(ENDPOINT_HANDLE_RADIUS, CONNECTOR_HANDLE_HIT_MIN_PX);
}

export type EndpointRole = "source" | "target";

export interface EndpointHit {
  readonly connectorId: ConnectorId;
  readonly role: EndpointRole;
  readonly endpoint: EndpointRef;
  readonly position: Point;
  readonly distance: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function endpointWorldPosition(
  ctx: ToolContext,
  connector: ConnectorRecord,
  role: EndpointRole,
): Point | null {
  const endpoint = role === "source" ? connector.source : connector.target;
  if (endpoint.kind === "free") {
    return { x: endpoint.position.x, y: endpoint.position.y };
  }
  const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === endpoint.nodeId);
  if (node === undefined) return null;
  const portId = endpoint.portId;
  if (portId === undefined) return null;
  const registry = ctx.engine.pluginHost.nodeRegistry;
  if (registry.get(node.type) === undefined) return null;
  return resolvePortWorldFromRegistry(registry, node, portId).position;
}

/** The sole selected connector when select mode has exactly one selected. */
function getSingleSelectedConnector(ctx: ToolContext): ConnectorRecord | null {
  if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return null;
  const selection = ctx.engine.getSelection();
  if (selection.connectorIds.length !== 1 || selection.nodeIds.length > 0) return null;
  const id = selection.connectorIds[0]!;
  return ctx.engine.documentStore.getDocument().connectors.find((c) => c.id === id) ?? null;
}

/** Nearest endpoint marker on `connector` within `radius`, or `null`. */
export function findConnectorEndpointHit(
  ctx: ToolContext,
  connector: ConnectorRecord,
  world: Point,
  radius: number = ENDPOINT_HANDLE_RADIUS,
): EndpointHit | null {
  if (
    buildRoutingContext(
      ctx.engine.documentStore.getDocument(),
      ctx.engine.pluginHost.nodeRegistry,
      connector,
    ) === null
  ) {
    return null;
  }

  let best: EndpointHit | null = null;
  for (const role of ["source", "target"] as const) {
    const position = endpointWorldPosition(ctx, connector, role);
    if (position === null) continue;
    const dist = distance(world, position);
    if (dist > radius) continue;
    const endpoint = role === "source" ? connector.source : connector.target;
    if (best === null || dist < best.distance) {
      best = { connectorId: connector.id, role, endpoint, position, distance: dist };
    }
  }
  return best;
}

/** Nearest endpoint marker on the selected connector within `radius`, or `null`. */
export function findSelectedConnectorEndpointHit(
  ctx: ToolContext,
  world: Point,
  radius: number = ENDPOINT_HANDLE_RADIUS,
): EndpointHit | null {
  const connector = getSingleSelectedConnector(ctx);
  if (connector === null) return null;
  return findConnectorEndpointHit(ctx, connector, world, radius);
}

export { endpointRefsEqual };
