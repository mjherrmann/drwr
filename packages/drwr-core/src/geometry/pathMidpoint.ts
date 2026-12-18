/**
 * Arc-length midpoint along a sampled polyline path.
 */

import type { Point } from "../types";

/** Arc-length midpoint of a sampled path (falls back to the first/only point). */
export function labelAtPathMidpoint(points: readonly Point[]): Point | null {
  if (points.length === 0) return null;
  if (points.length === 1) return { ...points[0]! };

  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  if (total < 1e-9) return { ...points[0]! };

  const half = total / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (walked + segLen >= half) {
      const t = segLen < 1e-9 ? 0 : (half - walked) / segLen;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += segLen;
  }
  return { ...points[points.length - 1]! };
}
