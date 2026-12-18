/**
 * Pure flip geometry for selection horizontal/vertical mirroring.
 *
 * Computes new node positions + rotations and connector endpoint/waypoint
 * patches. No history or store imports — consumed by FlipSelectionCommand.
 */

import type { ConnectorMoveEntry } from "../history/MoveNodesCommand";
import type {
  ConnectorRecord,
  EndpointRef,
  NodeId,
  NodeRecord,
  Point,
  PortEndpointRef,
  Rect,
} from "../types";
import { selectionUnionAabb, visualAabb } from "./alignDistribute";
import { freeEndpoint, isFreeEndpoint, isPortEndpoint, portEndpoint } from "./endpoints";
import { normalizeAngle } from "./rotation";
import {
  encodeParametricPortId,
  isOutlineEdgePortId,
  parseParametricPortId,
  type ParametricPortEdge,
} from "../ports/parametricPortId";

export type FlipAxis = "horizontal" | "vertical";

export interface FlipNodeEntry {
  readonly nodeId: NodeId;
  readonly previousBounds: Rect;
  readonly nextBounds: Rect;
  readonly previousRotation: number;
  readonly nextRotation: number;
}

function centerX(r: Rect): number {
  return r.x + r.width / 2;
}

function centerY(r: Rect): number {
  return r.y + r.height / 2;
}

function flipRotation(_axis: FlipAxis, rotation: number): number {
  // Both axes use negation (360 − θ) to keep text readable after flip.
  // The geometric "mirror" for vertical would be (180 − θ), but that
  // produces 180° for 0°-rotated nodes → upside-down text.
  return normalizeAngle(360 - rotation);
}

function mirrorPoint(axis: FlipAxis, point: Point, center: Point): Point {
  if (axis === "horizontal") {
    return { x: 2 * center.x - point.x, y: point.y };
  }
  return { x: point.x, y: 2 * center.y - point.y };
}

// ─── Port ID mirroring ───────────────────────────────────────────────────────

/** Mirror a cardinal edge letter across the flip axis. */
function mirrorEdge(axis: FlipAxis, edge: ParametricPortEdge): ParametricPortEdge {
  if (axis === "horizontal") {
    if (edge === "e") return "w";
    if (edge === "w") return "e";
    return edge;
  }
  // vertical
  if (edge === "n") return "s";
  if (edge === "s") return "n";
  return edge;
}

/**
 * Horizontal flip swaps east/west, mirrors t on north/south.
 * Vertical flip swaps north/south, mirrors t on east/west.
 *
 * The `t` parameter runs left→right on n/s edges and top→bottom on e/w edges.
 * When the edge itself doesn't swap but the perpendicular axis flips, the
 * position along the edge reverses.
 */
function mirrorParametricT(axis: FlipAxis, edge: ParametricPortEdge, t: number): number {
  if (axis === "horizontal") {
    // n/s edges run left→right: mirror reverses position along the edge
    if (edge === "n" || edge === "s") return 1 - t;
    return t;
  }
  // vertical: e/w edges run top→bottom: mirror reverses position along the edge
  if (edge === "e" || edge === "w") return 1 - t;
  return t;
}

const NAMED_MIRROR_HORIZONTAL: Readonly<Record<string, string>> = {
  east: "west",
  west: "east",
  ne: "nw",
  nw: "ne",
  se: "sw",
  sw: "se",
  "e-q1": "w-q1",
  "e-q2": "w-q2",
  "w-q1": "e-q1",
  "w-q2": "e-q2",
  "n-q1": "n-q2",
  "n-q2": "n-q1",
  "s-q1": "s-q2",
  "s-q2": "s-q1",
};

const NAMED_MIRROR_VERTICAL: Readonly<Record<string, string>> = {
  north: "south",
  south: "north",
  ne: "se",
  se: "ne",
  nw: "sw",
  sw: "nw",
  "n-q1": "s-q1",
  "n-q2": "s-q2",
  "s-q1": "n-q1",
  "s-q2": "n-q2",
  "e-q1": "e-q2",
  "e-q2": "e-q1",
  "w-q1": "w-q2",
  "w-q2": "w-q1",
};

/**
 * Mirror a port id across the given flip axis. Returns the original id when
 * the port grammar is unrecognised (e.g. outline-edge ports which are shape-
 * specific and cannot be generically mirrored).
 */
export function mirrorPortId(axis: FlipAxis, portId: string): string {
  // Named cardinals / corners / quarters
  const namedMap = axis === "horizontal" ? NAMED_MIRROR_HORIZONTAL : NAMED_MIRROR_VERTICAL;
  const mapped = namedMap[portId];
  if (mapped !== undefined) return mapped;

  // Outline-edge ports (p:o{i}:{t}) — shape-specific, cannot generically mirror
  if (isOutlineEdgePortId(portId)) return portId;

  // Parametric AABB ports (p:{n|e|s|w}:{t})
  try {
    const { edge, t } = parseParametricPortId(portId);
    const newEdge = mirrorEdge(axis, edge);
    const newT = mirrorParametricT(axis, edge, t);
    return encodeParametricPortId(newEdge, newT);
  } catch {
    // Unknown grammar — leave unchanged
    return portId;
  }
}

// ─── Endpoint mirroring ──────────────────────────────────────────────────────

function mirrorEndpoint(axis: FlipAxis, endpoint: EndpointRef, center: Point): EndpointRef {
  if (isFreeEndpoint(endpoint)) {
    return freeEndpoint(mirrorPoint(axis, endpoint.position, center));
  }
  return endpoint;
}

/** Mirror a port endpoint's portId for an endpoint attached to a selected (flipping) node. */
function mirrorPortEndpoint(axis: FlipAxis, endpoint: PortEndpointRef): PortEndpointRef {
  if (endpoint.portId === undefined) return endpoint;
  const mirrored = mirrorPortId(axis, endpoint.portId);
  if (mirrored === endpoint.portId) return endpoint;
  return portEndpoint(endpoint.nodeId, mirrored);
}

// ─── Main computation ────────────────────────────────────────────────────────

/**
 * Compute flip moves for a set of selected nodes and connectors.
 *
 * Mirrors node visual centers across the selection AABB center and flips
 * rotations. For connectors: mirrors port ids on endpoints attached to
 * selected (flipping) nodes, mirrors free endpoints about the center,
 * and mirrors all waypoints.
 */
export function computeFlipMoves(
  axis: FlipAxis,
  nodes: readonly NodeRecord[],
  connectors: readonly ConnectorRecord[],
  selectedNodeIds: ReadonlySet<NodeId>,
): { nodeEntries: readonly FlipNodeEntry[]; connectorEntries: readonly ConnectorMoveEntry[] } {
  if (nodes.length === 0) {
    return { nodeEntries: [], connectorEntries: [] };
  }

  const aabb = selectionUnionAabb(nodes);
  if (aabb === null) {
    return { nodeEntries: [], connectorEntries: [] };
  }

  const center: Point = { x: centerX(aabb), y: centerY(aabb) };

  const nodeEntries: FlipNodeEntry[] = [];
  for (const node of nodes) {
    const vAabb = visualAabb(node);
    const oldCenter: Point = { x: centerX(vAabb), y: centerY(vAabb) };
    const newCenter = mirrorPoint(axis, oldCenter, center);

    const dx = newCenter.x - oldCenter.x;
    const dy = newCenter.y - oldCenter.y;

    const nextBounds: Rect = {
      x: node.bounds.x + dx,
      y: node.bounds.y + dy,
      width: node.bounds.width,
      height: node.bounds.height,
    };

    nodeEntries.push({
      nodeId: node.id,
      previousBounds: { ...node.bounds },
      nextBounds,
      previousRotation: node.rotation,
      nextRotation: flipRotation(axis, node.rotation),
    });
  }

  const connectorEntries: ConnectorMoveEntry[] = [];
  for (const connector of connectors) {
    const sourceAttachesSelected =
      isPortEndpoint(connector.source) && selectedNodeIds.has(connector.source.nodeId);
    const targetAttachesSelected =
      isPortEndpoint(connector.target) && selectedNodeIds.has(connector.target.nodeId);

    let nextSource: EndpointRef;
    if (sourceAttachesSelected) {
      nextSource = mirrorPortEndpoint(axis, connector.source as PortEndpointRef);
    } else {
      nextSource = mirrorEndpoint(axis, connector.source, center);
    }

    let nextTarget: EndpointRef;
    if (targetAttachesSelected) {
      nextTarget = mirrorPortEndpoint(axis, connector.target as PortEndpointRef);
    } else {
      nextTarget = mirrorEndpoint(axis, connector.target, center);
    }

    const nextWaypoints = connector.waypoints.map((wp) => mirrorPoint(axis, wp, center));

    connectorEntries.push({
      connectorId: connector.id,
      previousSource: connector.source,
      previousTarget: connector.target,
      previousWaypoints: connector.waypoints,
      nextSource,
      nextTarget,
      nextWaypoints,
    });
  }

  return { nodeEntries, connectorEntries };
}
