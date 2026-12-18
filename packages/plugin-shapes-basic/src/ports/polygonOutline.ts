/**
 * Shared polygon outline projection + outward normals for connector attachment.
 * Kept free of shape-module imports so polygon factories can bind handlers
 * without circular dependencies.
 */

import type { NodeRecord, Point } from "@drwr/core";

const EPS = 1e-6;
/** ~0.5px local — projection float error must still match the edge. */
const NEAR_TOL_SQ = 0.25;

function normalize(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  return len === 0 ? v : { x: v.x / len, y: v.y / len };
}

function nodeCenter(bounds: { readonly width: number; readonly height: number }): Point {
  return { x: bounds.width / 2, y: bounds.height / 2 };
}

function distanceSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function raySegmentIntersection(
  origin: Point,
  dir: Point,
  segA: Point,
  segB: Point,
): number | null {
  const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;
  const sdx = segB.x - segA.x;
  const sdy = segB.y - segA.y;
  const denom = cross(dir.x, dir.y, sdx, sdy);
  if (Math.abs(denom) < EPS) return null;

  const ox = segA.x - origin.x;
  const oy = segA.y - origin.y;
  const t = cross(ox, oy, sdx, sdy) / denom;
  const s = cross(ox, oy, dir.x, dir.y) / denom;

  if (t >= -EPS && t <= 1 + EPS && s >= -EPS && s <= 1 + EPS) {
    return Math.max(0, t);
  }
  return null;
}

function pointOnRay(origin: Point, dir: Point, t: number): Point {
  return { x: origin.x + dir.x * t, y: origin.y + dir.y * t };
}

function smallestRayHit(hits: readonly (number | null)[]): number | null {
  let best: number | null = null;
  for (const t of hits) {
    if (t === null) continue;
    if (best === null || t < best) best = t;
  }
  return best;
}

export function projectPolygonAttachment(
  marker: Point,
  center: Point,
  vertices: readonly Point[],
): Point {
  const dx = center.x - marker.x;
  const dy = center.y - marker.y;
  const hits: number[] = [];

  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    const t = raySegmentIntersection(marker, { x: dx, y: dy }, a, b);
    if (t !== null) hits.push(t);
  }

  const best = smallestRayHit(hits);
  if (best === null) return marker;
  return pointOnRay(marker, { x: dx, y: dy }, best);
}

function polygonEdgeOutwardNormal(edgeA: Point, edgeB: Point, center: Point): Point {
  const ex = edgeB.x - edgeA.x;
  const ey = edgeB.y - edgeA.y;
  let nx = -ey;
  let ny = ex;
  const mid = { x: (edgeA.x + edgeB.x) / 2, y: (edgeA.y + edgeB.y) / 2 };
  const toCenterX = center.x - mid.x;
  const toCenterY = center.y - mid.y;
  if (nx * toCenterX + ny * toCenterY > 0) {
    nx = ey;
    ny = -ex;
  }
  return normalize({ x: nx, y: ny });
}

function pointNearSegment(point: Point, a: Point, b: Point): boolean {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const apx = point.x - a.x;
  const apy = point.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < EPS) return distanceSq(point, a) <= NEAR_TOL_SQ;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
  const proj = { x: a.x + abx * t, y: a.y + aby * t };
  return distanceSq(point, proj) <= NEAR_TOL_SQ;
}

function pointNearVertex(point: Point, vertex: Point): boolean {
  return distanceSq(point, vertex) <= NEAR_TOL_SQ;
}

function polygonVertexOutwardBisector(
  vertex: Point,
  center: Point,
  vertices: readonly Point[],
): Point | null {
  const n = vertices.length;
  let idx = -1;
  for (let i = 0; i < n; i += 1) {
    if (pointNearVertex(vertex, vertices[i]!)) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return null;

  const prev = vertices[(idx + n - 1) % n]!;
  const next = vertices[(idx + 1) % n]!;
  const normalA = polygonEdgeOutwardNormal(prev, vertex, center);
  const normalB = polygonEdgeOutwardNormal(vertex, next, center);
  return normalize({ x: normalA.x + normalB.x, y: normalA.y + normalB.y });
}

/**
 * Outward unit normal at an attachment on a polygon ring.
 * Falls back to center→attachment radial when the point is not near a vertex/edge
 * (avoids AABB port normals that pull bezier handles into the silhouette).
 */
export function polygonOutlineNormal(
  attachment: Point,
  center: Point,
  vertices: readonly Point[],
): Point {
  for (const vertex of vertices) {
    if (pointNearVertex(attachment, vertex)) {
      const bisector = polygonVertexOutwardBisector(vertex, center, vertices);
      if (bisector !== null) return bisector;
    }
  }

  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    if (pointNearSegment(attachment, a, b)) {
      return polygonEdgeOutwardNormal(a, b, center);
    }
  }

  return normalize({
    x: attachment.x - center.x,
    y: attachment.y - center.y,
  });
}

export type OutlineVerticesFn = (width: number, height: number) => readonly Point[];

/**
 * Shared connector attachment handlers for any polygon silhouette.
 * Bind these on the node type so ports, projection, and normals use one vertex source.
 */
export function polygonOutlineHandlers(getVertices: OutlineVerticesFn): {
  projectPortAttachment: (node: NodeRecord, markerLocal: Point) => Point;
  portOutwardNormal: (node: NodeRecord, attachmentLocal: Point) => Point;
  getOutlineRing: (node: NodeRecord) => readonly Point[];
} {
  return {
    projectPortAttachment(node, markerLocal) {
      const center = nodeCenter(node.bounds);
      return projectPolygonAttachment(
        markerLocal,
        center,
        getVertices(node.bounds.width, node.bounds.height),
      );
    },
    portOutwardNormal(node, attachmentLocal) {
      const center = nodeCenter(node.bounds);
      return polygonOutlineNormal(
        attachmentLocal,
        center,
        getVertices(node.bounds.width, node.bounds.height),
      );
    },
    getOutlineRing(node) {
      return getVertices(node.bounds.width, node.bounds.height);
    },
  };
}
