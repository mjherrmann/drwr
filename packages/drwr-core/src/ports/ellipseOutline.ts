/**
 * Equal-chord sampling of an ellipse inscribed in a width×height AABB.
 * Used as an outline ring so circle/ellipse port density tracks perimeter length
 * and Effective_Grid_Unit (not AABB edge projection).
 */

import type { Point } from "../types";

const EPS = 1e-9;

/** Ramanujan approximation for ellipse perimeter. */
export function ellipsePerimeter(rx: number, ry: number): number {
  if (rx <= 0 || ry <= 0) return 0;
  const h = ((rx - ry) * (rx - ry)) / ((rx + ry) * (rx + ry));
  return Math.PI * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/**
 * Closed polyline on the ellipse with consecutive chord lengths ≈ `chordTarget`.
 * Point count scales with perimeter / chordTarget (larger ellipse → more points).
 */
export function ellipseEqualChordRing(
  width: number,
  height: number,
  chordTarget: number,
): Point[] {
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2;
  const ry = height / 2;
  if (rx <= EPS || ry <= EPS) return [];

  const target = Math.max(chordTarget, EPS);
  const peri = ellipsePerimeter(rx, ry);
  const n = Math.max(8, Math.round(peri / target));

  const atAngle = (a: number): Point => ({
    x: cx + rx * Math.cos(a),
    y: cy + ry * Math.sin(a),
  });

  // True circle: equal angle ≡ equal chord. Snap count to a multiple of 4 so
  // samples include the cardinals and gaps stay uniform around them.
  if (Math.abs(rx - ry) <= EPS) {
    const nCard = Math.max(8, Math.round(n / 4) * 4);
    const pts: Point[] = [];
    for (let i = 0; i < nCard; i++) {
      pts.push(atAngle(-Math.PI / 2 + (i * 2 * Math.PI) / nCard));
    }
    return pts;
  }

  // Ellipse: walk a fine angular mesh and emit when chord from last point ≥ target.
  const fineSteps = Math.max(64, n * 12);
  const dθ = (2 * Math.PI) / fineSteps;
  const pts: Point[] = [];
  let last = atAngle(-Math.PI / 2);
  pts.push(last);
  for (let i = 1; i < fineSteps; i++) {
    const p = atAngle(-Math.PI / 2 + i * dθ);
    if (Math.hypot(p.x - last.x, p.y - last.y) + EPS >= target) {
      pts.push(p);
      last = p;
    }
  }

  if (pts.length < 8) {
    const fallback: Point[] = [];
    for (let i = 0; i < 8; i++) {
      fallback.push(atAngle(-Math.PI / 2 + (i * 2 * Math.PI) / 8));
    }
    return fallback;
  }
  return pts;
}
