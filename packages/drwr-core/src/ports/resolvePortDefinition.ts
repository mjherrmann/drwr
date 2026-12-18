/**
 * Resolve a stored port id to a PortDefinition marker without consulting the
 * Port_Offer_Set. Accepts legacy named / quarter ids, AABB Parametric_Port_Id,
 * and outline-edge ids (`p:o{i}:{t}`) when an outline ring is supplied.
 */

import type { PortDefinition } from "../plugins/types";
import type { NodeRecord, Point, Rect } from "../types";
import { markerOnCircumcircle } from "./markerCircle";
import {
  isOutlineEdgePortId,
  type ParametricPortEdge,
  parseOutlineEdgePortId,
  parseParametricPortId,
} from "./parametricPortId";

export interface ResolvePortDefinitionOptions {
  /** Closed outline ring in local space; required to resolve `p:o{i}:{t}` ids. */
  readonly outlineRing?: readonly Point[];
}

/** Local AABB marker for edge letter + fraction `t` (`t=0` at west/north end). */
export function markerLocalFromEdgeT(
  bounds: Pick<Rect, "width" | "height">,
  edge: ParametricPortEdge,
  t: number,
): Point {
  const w = bounds.width;
  const h = bounds.height;
  switch (edge) {
    case "n":
      return { x: t * w, y: 0 };
    case "e":
      return { x: w, y: t * h };
    case "s":
      return { x: t * w, y: h };
    case "w":
      return { x: 0, y: t * h };
  }
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Outline sample at equal-chord `t` on edge `edgeIndex`, mapped to the
 * circumcircle marker manifold.
 */
export function markerLocalFromOutlineEdgeT(
  bounds: Pick<Rect, "width" | "height">,
  ring: readonly Point[],
  edgeIndex: number,
  t: number,
): Point {
  const n = ring.length;
  if (n < 2) {
    throw new Error("markerLocalFromOutlineEdgeT failed: outline ring needs ≥2 vertices");
  }
  const i = ((edgeIndex % n) + n) % n;
  const start = ring[i]!;
  const end = ring[(i + 1) % n]!;
  const clampedT = Math.min(1, Math.max(0, t));
  return markerOnCircumcircle(bounds, lerpPoint(start, end, clampedT));
}

/** Point on the outline edge at equal-chord parameter `t` (attachment source). */
export function outlinePointFromEdgeT(
  ring: readonly Point[],
  edgeIndex: number,
  t: number,
): Point {
  const n = ring.length;
  if (n < 2) {
    throw new Error("outlinePointFromEdgeT failed: outline ring needs ≥2 vertices");
  }
  const i = ((edgeIndex % n) + n) % n;
  const start = ring[i]!;
  const end = ring[(i + 1) % n]!;
  const clampedT = Math.min(1, Math.max(0, t));
  return lerpPoint(start, end, clampedT);
}

/** Legacy named / quarter ids → local marker matching `perimeterPorts`. */
function legacyLocal(
  bounds: Pick<Rect, "width" | "height">,
  portId: string,
): Point | undefined {
  const w = bounds.width;
  const h = bounds.height;
  switch (portId) {
    case "nw":
      return { x: 0, y: 0 };
    case "ne":
      return { x: w, y: 0 };
    case "se":
      return { x: w, y: h };
    case "sw":
      return { x: 0, y: h };
    case "north":
      return { x: w / 2, y: 0 };
    case "east":
      return { x: w, y: h / 2 };
    case "south":
      return { x: w / 2, y: h };
    case "west":
      return { x: 0, y: h / 2 };
    case "n-q1":
      return { x: w / 4, y: 0 };
    case "n-q2":
      return { x: (3 * w) / 4, y: 0 };
    case "e-q1":
      return { x: w, y: h / 4 };
    case "e-q2":
      return { x: w, y: (3 * h) / 4 };
    case "s-q1":
      return { x: w / 4, y: h };
    case "s-q2":
      return { x: (3 * w) / 4, y: h };
    case "w-q1":
      return { x: 0, y: h / 4 };
    case "w-q2":
      return { x: 0, y: (3 * h) / 4 };
    default:
      return undefined;
  }
}

/**
 * Map a port id to a PortDefinition using node bounds (and outline ring for
 * `p:o…` ids). Throws when the id is unknown/malformed, or when an outline id
 * is resolved without a ring.
 */
export function resolvePortDefinition(
  node: NodeRecord,
  portId: string,
  options: ResolvePortDefinitionOptions = {},
): PortDefinition {
  const legacy = legacyLocal(node.bounds, portId);
  if (legacy !== undefined) {
    return { id: portId, local: legacy };
  }

  if (isOutlineEdgePortId(portId)) {
    const ring = options.outlineRing;
    if (ring === undefined || ring.length < 2) {
      throw new Error(
        `resolvePortDefinition failed: outline port id '${portId}' requires an outline ring`,
      );
    }
    const { edgeIndex, t } = parseOutlineEdgePortId(portId);
    if (edgeIndex >= ring.length) {
      throw new Error(
        `resolvePortDefinition failed: outline edge index ${edgeIndex} out of range for port id '${portId}'`,
      );
    }
    return {
      id: portId,
      local: markerLocalFromOutlineEdgeT(node.bounds, ring, edgeIndex, t),
    };
  }

  try {
    const { edge, t } = parseParametricPortId(portId);
    return { id: portId, local: markerLocalFromEdgeT(node.bounds, edge, t) };
  } catch {
    throw new Error(
      `resolvePortDefinition failed: unknown or malformed port id '${portId}'`,
    );
  }
}
