/**
 * Shared AABB port utilities for node types.
 *
 * Ports are defined in local unrotated, unscaled space (`0..w × 0..h`).
 * Port markers sit on the AABB perimeter. Optional outline projection is
 * supplied by the node type (`projectPortAttachment` / `portOutwardNormal`).
 *
 * {@link perimeterPorts} is the fixed-16 fixture/oracle. Live offer sets use
 * {@link adaptivePerimeterPorts}. Resolve uses {@link resolvePortDefinition}
 * and does not consult the offer set.
 */

import { mapLocalToWorld } from "../geometry";
import type { NodeRegistry, PortDefinition } from "../plugins/types";
import type { NodeRecord, Point } from "../types";
import {
  isOutlineEdgePortId,
  parseParametricPortId,
  type ParametricPortEdge,
} from "./parametricPortId";
import { resolvePortDefinition } from "./resolvePortDefinition";

export {
  adaptivePerimeterPorts,
  localChordTargetForSegment,
  localChordTargetForUniformScale,
  portOfferSpacing,
  PORT_COINCIDENCE_EPSILON,
  type AdaptivePortsOptions,
} from "./adaptivePerimeterPorts";
export {
  ellipseEqualChordRing,
  ellipsePerimeter,
} from "./ellipseOutline";
export {
  markerCircleRadius,
  markerOnCircumcircle,
  nodeLocalCenter,
  pointOnMarkerCircle,
} from "./markerCircle";
export {
  encodeOutlineEdgePortId,
  encodeParametricPortId,
  isOutlineEdgePortId,
  parseOutlineEdgePortId,
  parseParametricPortId,
  type ParametricPortEdge,
  type ParsedOutlineEdgePortId,
  type ParsedParametricPortId,
} from "./parametricPortId";
export {
  CARDINAL_START_ARROW_PORT_IDS,
  MAX_START_ARROW_EDGE_COUNT,
  isOutlineEdgeMidpointPortId,
  isStartArrowPortId,
  outlineEdgeCountFromOffer,
  startArrowOutlineEdgeIndices,
  startArrowPortIdsFromOffer,
} from "./startArrowPorts";
export {
  markerLocalFromEdgeT,
  markerLocalFromOutlineEdgeT,
  outlinePointFromEdgeT,
  resolvePortDefinition,
  type ResolvePortDefinitionOptions,
} from "./resolvePortDefinition";

function normalize(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  return len === 0 ? v : { x: v.x / len, y: v.y / len };
}

/** AABB outward unit direction for a parametric / quarter edge letter. */
const EDGE_OUTWARD: Readonly<Record<ParametricPortEdge, Point>> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
};

/**
 * Local outward direction per named / legacy port id.
 * Used when the node type does not supply an outline normal.
 */
const LOCAL_OUTWARD_DIRECTIONS: Readonly<Record<string, Point>> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
  nw: normalize({ x: -1, y: -1 }),
  ne: normalize({ x: 1, y: -1 }),
  se: normalize({ x: 1, y: 1 }),
  sw: normalize({ x: -1, y: 1 }),
  "n-q1": { x: 0, y: -1 },
  "n-q2": { x: 0, y: -1 },
  "e-q1": { x: 1, y: 0 },
  "e-q2": { x: 1, y: 0 },
  "s-q1": { x: 0, y: 1 },
  "s-q2": { x: 0, y: 1 },
  "w-q1": { x: -1, y: 0 },
  "w-q2": { x: -1, y: 0 },
};

/** Resolve AABB outward for named, legacy quarter, or parametric port ids. */
function localOutwardForPortId(portId: string): Point | undefined {
  const named = LOCAL_OUTWARD_DIRECTIONS[portId];
  if (named !== undefined) return named;
  if (isOutlineEdgePortId(portId)) return undefined;
  try {
    const { edge } = parseParametricPortId(portId);
    return EDGE_OUTWARD[edge];
  } catch {
    return undefined;
  }
}

/**
 * @deprecated Use {@link perimeterPorts} for the full 16-port layout.
 * Retained for backward-compatible imports; cardinal port coordinates are
 * identical to the corresponding entries in `perimeterPorts`.
 */
export function defaultEdgePorts(node: NodeRecord): readonly PortDefinition[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  return [
    { id: "north", local: { x: w / 2, y: 0 } },
    { id: "east", local: { x: w, y: h / 2 } },
    { id: "south", local: { x: w / 2, y: h } },
    { id: "west", local: { x: 0, y: h / 2 } },
  ];
}

/** Sixteen AABB-perimeter port markers: corners, edge centers, and quarter-edge midpoints. */
export function perimeterPorts(node: NodeRecord): readonly PortDefinition[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  return [
    { id: "nw", local: { x: 0, y: 0 } },
    { id: "n-q1", local: { x: w / 4, y: 0 } },
    { id: "north", local: { x: w / 2, y: 0 } },
    { id: "n-q2", local: { x: (3 * w) / 4, y: 0 } },
    { id: "ne", local: { x: w, y: 0 } },
    { id: "e-q1", local: { x: w, y: h / 4 } },
    { id: "east", local: { x: w, y: h / 2 } },
    { id: "e-q2", local: { x: w, y: (3 * h) / 4 } },
    { id: "se", local: { x: w, y: h } },
    { id: "s-q2", local: { x: (3 * w) / 4, y: h } },
    { id: "south", local: { x: w / 2, y: h } },
    { id: "s-q1", local: { x: w / 4, y: h } },
    { id: "sw", local: { x: 0, y: h } },
    { id: "w-q1", local: { x: 0, y: h / 4 } },
    { id: "west", local: { x: 0, y: h / 2 } },
    { id: "w-q2", local: { x: 0, y: (3 * h) / 4 } },
  ];
}

/** Port marker world position (for hit testing and connect affordances). */
export function portMarkerWorld(node: NodeRecord, port: PortDefinition): Point {
  return mapLocalToWorld(port.local, node);
}

function worldTangentFromLocalDirection(node: NodeRecord, localDir: Point): Point {
  const center = { x: node.bounds.width / 2, y: node.bounds.height / 2 };
  const origin = mapLocalToWorld(center, node);
  const tip = mapLocalToWorld(
    { x: center.x + localDir.x, y: center.y + localDir.y },
    node,
  );
  return normalize({ x: tip.x - origin.x, y: tip.y - origin.y });
}

export interface ResolvePortWorldOptions {
  readonly projectAttachment?: (node: NodeRecord, portLocal: Point) => Point;
  readonly outwardNormal?: (node: NodeRecord, attachmentLocal: Point) => Point | null;
  /** Required to resolve outline-edge parametric ids (`p:o{i}:{t}`). */
  readonly outlineRing?: readonly Point[];
}

/** Outward tangent in world space at the attachment point. */
export function portWorldTangent(
  node: NodeRecord,
  port: PortDefinition,
  attachmentLocal?: Point,
  outwardNormal?: (node: NodeRecord, attachmentLocal: Point) => Point | null,
): Point {
  const attachment = attachmentLocal ?? port.local;
  const outlineNormal = outwardNormal?.(node, attachment) ?? null;
  if (outlineNormal !== null) {
    return worldTangentFromLocalDirection(node, outlineNormal);
  }

  const localDir = localOutwardForPortId(port.id);
  if (localDir !== undefined) {
    return worldTangentFromLocalDirection(node, localDir);
  }

  const center = { x: node.bounds.width / 2, y: node.bounds.height / 2 };
  const radial = {
    x: attachment.x - center.x,
    y: attachment.y - center.y,
  };
  if (Math.hypot(radial.x, radial.y) < 1e-9) {
    throw new Error(
      `portWorldTangent failed: no outward direction defined for port id '${port.id}'`,
    );
  }
  return worldTangentFromLocalDirection(node, radial);
}

export interface ResolvedPortWorld {
  readonly position: Point;
  readonly tangent: Point;
}

/**
 * Resolve a port id to world attachment position and tangent.
 * Prefers {@link resolvePortDefinition} (legacy + parametric) so resolve does not
 * depend on the current Port_Offer_Set. Optional `getPorts` is a fallback for
 * exotic plugin ports outside the adaptive/legacy grammar.
 */
export function resolvePortWorld(
  node: NodeRecord,
  portId: string,
  getPorts?: (n: NodeRecord) => readonly PortDefinition[],
  options: ResolvePortWorldOptions = {},
): ResolvedPortWorld {
  let port: PortDefinition | undefined;
  try {
    port = resolvePortDefinition(node, portId, {
      ...(options.outlineRing !== undefined ? { outlineRing: options.outlineRing } : {}),
    });
  } catch {
    port = getPorts?.(node).find((candidate) => candidate.id === portId);
  }
  if (port === undefined) {
    throw new Error(
      `resolvePortWorld failed: port '${portId}' is not defined on node type '${node.type}'`,
    );
  }
  const attachmentLocal = options.projectAttachment?.(node, port.local) ?? port.local;
  return {
    position: mapLocalToWorld(attachmentLocal, node),
    tangent: portWorldTangent(node, port, attachmentLocal, options.outwardNormal),
  };
}

/** Resolve via the node registry's type definition (outline projection + normal). */
export function resolvePortWorldFromRegistry(
  registry: NodeRegistry,
  node: NodeRecord,
  portId: string,
): ResolvedPortWorld {
  const def = registry.get(node.type);
  if (def === undefined) {
    throw new Error(
      `resolvePortWorldFromRegistry failed: node type '${node.type}' is not registered`,
    );
  }
  const outlineRing = def.getOutlineRing?.(node);
  // Fallback getPorts without ctx — fixed exotic plugin ports only.
  return resolvePortWorld(node, portId, (n) => def.getPorts(n), {
    ...(outlineRing !== undefined ? { outlineRing } : {}),
    ...(def.projectPortAttachment !== undefined
      ? { projectAttachment: def.projectPortAttachment.bind(def) }
      : {}),
    ...(def.portOutwardNormal !== undefined
      ? { outwardNormal: def.portOutwardNormal.bind(def) }
      : {}),
  });
}
