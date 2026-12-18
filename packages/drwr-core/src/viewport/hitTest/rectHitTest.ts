/**
 * Rectangular hit collection helpers for marquee selection.
 */

import { pointInRect } from "../../geometry/rect";
import { segmentsIntersect } from "../../geometry/segmentIntersection";
import type { ConnectorId, NodeId, Point, Rect } from "../../types";

export interface RectHitResult {
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
}

/** Normalize pointer-down/up to a positive-width selection rectangle. */
export function normalizeSelectionRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** True when two axis-aligned rects overlap (inclusive edges). */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

/** True when line segment ab intersects rect r (inclusive edges). */
export function segmentIntersectsRect(a: Point, b: Point, r: Rect): boolean {
  if (pointInRect(a, r) || pointInRect(b, r)) return true;

  const left = r.x;
  const right = r.x + r.width;
  const top = r.y;
  const bottom = r.y + r.height;

  const edges: readonly [Point, Point][] = [
    [
      { x: left, y: top },
      { x: right, y: top },
    ],
    [
      { x: right, y: top },
      { x: right, y: bottom },
    ],
    [
      { x: right, y: bottom },
      { x: left, y: bottom },
    ],
    [
      { x: left, y: bottom },
      { x: left, y: top },
    ],
  ];

  for (const [start, end] of edges) {
    if (segmentsIntersect(a, b, start, end)) return true;
  }
  return false;
}
