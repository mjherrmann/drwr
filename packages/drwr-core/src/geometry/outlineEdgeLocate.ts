/**
 * Locate the nearest outline edge + equal-chord `t` for a local point, and
 * project AABB markers onto a polygon ring (marker → center ray).
 */

import type { Point } from "../types";

const EPS = 1e-9;

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function cross2(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function raySegmentIntersection(
  origin: Point,
  dir: Point,
  segA: Point,
  segB: Point,
): number | null {
  const sdx = segB.x - segA.x;
  const sdy = segB.y - segA.y;
  const denom = cross2(dir.x, dir.y, sdx, sdy);
  if (Math.abs(denom) < EPS) return null;

  const ox = segA.x - origin.x;
  const oy = segA.y - origin.y;
  const t = cross2(ox, oy, sdx, sdy) / denom;
  const s = cross2(ox, oy, dir.x, dir.y) / denom;

  if (t >= -EPS && t <= 1 + EPS && s >= -EPS && s <= 1 + EPS) {
    return Math.max(0, Math.min(1, t));
  }
  return null;
}

export type OutlineEdgeLocation = {
  readonly edgeIndex: number;
  readonly t: number;
};

/** Closest point on the closed ring to `point`, as edge index + chord `t`. */
export function closestOutlineEdgeLocation(
  point: Point,
  ring: readonly Point[],
): OutlineEdgeLocation | null {
  if (ring.length < 2) return null;
  let best: OutlineEdgeLocation | null = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const apx = point.x - a.x;
    const apy = point.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    const t =
      abLenSq < EPS ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
    const proj = lerpPoint(a, b, t);
    const distSq = (point.x - proj.x) ** 2 + (point.y - proj.y) ** 2;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = { edgeIndex: i, t };
    }
  }
  return best;
}

/**
 * Attachment on the outline: ray from `marker` toward `center` ∩ ring.
 * Falls back to closest ring point when the ray misses (degenerate poses).
 */
export function projectMarkerToOutline(
  marker: Point,
  center: Point,
  ring: readonly Point[],
): Point {
  const dir = { x: center.x - marker.x, y: center.y - marker.y };
  let bestT: number | null = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const t = raySegmentIntersection(marker, dir, a, b);
    if (t === null) continue;
    if (bestT === null || t < bestT) bestT = t;
  }
  if (bestT !== null) {
    return {
      x: marker.x + dir.x * bestT,
      y: marker.y + dir.y * bestT,
    };
  }
  const loc = closestOutlineEdgeLocation(marker, ring);
  if (loc === null) return marker;
  const a = ring[loc.edgeIndex]!;
  const b = ring[(loc.edgeIndex + 1) % ring.length]!;
  return lerpPoint(a, b, loc.t);
}
