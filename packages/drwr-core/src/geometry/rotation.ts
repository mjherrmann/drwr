/**
 * Rotation and angle helpers (single source of truth for angle math).
 *
 * Positive angles rotate clockwise in the y-down world/screen space, matching
 * the SVG `rotate()` convention so that hit testing and both render backends
 * agree. `unrotatePoint` is the exact inverse of `rotatePoint`.
 */

import type { Point, Rect } from "../types";

const DEG_TO_RAD = Math.PI / 180;

/** Normalize any angle in degrees to the half-open range `[0, 360)`. */
export function normalizeAngle(deg: number): number {
  const wrapped = deg % 360;
  const positive = wrapped < 0 ? wrapped + 360 : wrapped;
  // A tiny negative input (e.g. -5e-324) rounds to exactly 360 when 360 is
  // added; fold that back to 0 so the result stays in [0, 360). The `=== 0`
  // branch also collapses the `-0` produced by inputs like -360 to `+0`.
  if (positive >= 360 - 1e-9 || positive < 1e-9) return 0;
  return positive;
}

/** Center of a rectangle. */
export function rectCenter(bounds: Rect): Point {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

/** Rotate `point` clockwise by `angleDeg` around `pivot`. */
export function rotatePoint(point: Point, pivot: Point, angleDeg: number): Point {
  const rad = angleDeg * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
}

/** Inverse of {@link rotatePoint}: rotate `point` by `-angleDeg` around `pivot`. */
export function unrotatePoint(point: Point, pivot: Point, angleDeg: number): Point {
  return rotatePoint(point, pivot, -angleDeg);
}

/**
 * The four corners of `bounds` after rotation (no scale) around its center,
 * ordered top-left, top-right, bottom-right, bottom-left in local order.
 */
export function getRotatedCorners(bounds: Rect, rotationDeg: number): readonly Point[] {
  const pivot = rectCenter(bounds);
  const corners: readonly Point[] = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
  ];
  return corners.map((corner) => rotatePoint(corner, pivot, rotationDeg));
}
