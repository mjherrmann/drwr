/**
 * Connector path sampling for backend-agnostic hit testing.
 */

import type { Point } from "../../types";

/** Euclidean distance between two points. */
export function distance(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Sample points along a polyline at most `spacing` world units apart. */
export function samplePolyline(points: readonly Point[], spacing: number): readonly Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [points[0]!];
  const samples: Point[] = [points[0]!];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1]!;
    const end = points[i]!;
    const segLen = distance(start, end);
    if (segLen === 0) continue;
    let traveled = spacing - carry;
    while (traveled < segLen) {
      const t = traveled / segLen;
      samples.push({
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      });
      traveled += spacing;
    }
    carry = segLen - (traveled - spacing);
    if (carry < 0) carry = 0;
  }
  const last = points[points.length - 1]!;
  if (samples[samples.length - 1] !== last) {
    samples.push(last);
  }
  return samples;
}

/** Shortest distance from `point` to line segment `ab`. */
export function pointToSegmentDistance(point: Point, a: Point, b: Point): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const apx = point.x - a.x;
  const apy = point.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq === 0) return distance(point, a);
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
  return distance(point, { x: a.x + abx * t, y: a.y + aby * t });
}

/** Shortest distance from `point` to any edge of a closed polygon ring. */
export function minDistanceToClosedPolygon(
  point: Point,
  vertices: readonly Point[],
): number {
  if (vertices.length === 0) return Infinity;
  if (vertices.length === 1) return distance(point, vertices[0]!);
  let best = Infinity;
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    best = Math.min(best, pointToSegmentDistance(point, a, b));
  }
  return best;
}

/** True when `point` is within `tolerance` of any sample on the polyline. */
export function pointNearPolyline(
  point: Point,
  polyline: readonly Point[],
  tolerance: number,
): boolean {
  for (const sample of samplePolyline(polyline, tolerance)) {
    if (distance(point, sample) <= tolerance) return true;
  }
  return false;
}
