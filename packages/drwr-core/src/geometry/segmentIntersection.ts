/**
 * Proper (transverse) segment intersection and inclusive hit-test helper.
 */

import type { Point } from "../types";

const DEFAULT_EPS = 1e-10;

export type SegmentIntersection =
  | {
      readonly kind: "proper";
      readonly point: Point;
      readonly t: number;
      readonly u: number;
    }
  | { readonly kind: "none" };

function orientation(p: Point, q: Point, r: Point, eps: number): number {
  const value = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(value) < eps) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(p: Point, q: Point, r: Point, eps: number): boolean {
  return (
    q.x <= Math.max(p.x, r.x) + eps &&
    q.x >= Math.min(p.x, r.x) - eps &&
    q.y <= Math.max(p.y, r.y) + eps &&
    q.y >= Math.min(p.y, r.y) - eps
  );
}

/**
 * Proper (transverse) intersection of open segments ab and cd.
 * Returns none for misses, endpoint-only touches, and collinear overlaps.
 */
export function segmentIntersection(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  eps: number = DEFAULT_EPS,
): SegmentIntersection {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const cdx = d.x - c.x;
  const cdy = d.y - c.y;
  const denom = abx * cdy - aby * cdx;
  if (Math.abs(denom) <= eps) return { kind: "none" };

  const acx = c.x - a.x;
  const acy = c.y - a.y;
  const t = (acx * cdy - acy * cdx) / denom;
  const u = (acx * aby - acy * abx) / denom;

  if (t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps) {
    return { kind: "none" };
  }

  return {
    kind: "proper",
    point: { x: a.x + t * abx, y: a.y + t * aby },
    t,
    u,
  };
}

/**
 * Inclusive segment intersection for hit-testing: proper crosses, endpoint
 * touches, and collinear overlaps all count as intersecting.
 */
export function segmentsIntersect(
  p1: Point,
  q1: Point,
  p2: Point,
  q2: Point,
  eps: number = DEFAULT_EPS,
): boolean {
  const o1 = orientation(p1, q1, p2, eps);
  const o2 = orientation(p1, q1, q2, eps);
  const o3 = orientation(p2, q2, p1, eps);
  const o4 = orientation(p2, q2, q1, eps);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1, eps)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1, eps)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2, eps)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2, eps)) return true;
  return false;
}
