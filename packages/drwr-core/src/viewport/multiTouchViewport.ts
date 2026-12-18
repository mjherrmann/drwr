/**
 * Pure multi-touch viewport math — midpoint, distance, pan delta, pinch factor.
 */

import type { Point } from "../types";

/** Minimum distance ratio from 1.0 before a multi-touch move counts as pinch zoom. */
export const MULTI_TOUCH_PINCH_MIN_RATIO = 1.03;

/** Midpoint between two screen-space points. */
export function touchMidpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Euclidean distance between two screen-space points. */
export function touchDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Screen-space pan delta from midpoint movement. */
export function multiTouchPanDelta(prevMidpoint: Point, nextMidpoint: Point): {
  dx: number;
  dy: number;
} {
  return {
    dx: nextMidpoint.x - prevMidpoint.x,
    dy: nextMidpoint.y - prevMidpoint.y,
  };
}

/**
 * Multiplicative pinch zoom factor from inter-finger distance change.
 * Returns 1 when the previous distance is too small, or when the change is
 * within the deadzone (two-finger pan must not jitter-zoom).
 */
export function multiTouchPinchFactor(prevDistance: number, nextDistance: number): number {
  if (!(prevDistance > 1e-6)) return 1;
  const factor = nextDistance / prevDistance;
  if (!Number.isFinite(factor) || factor <= 0) return 1;
  // Absorb finger jitter during two-finger pan; intentional pinch clears this.
  if (factor > 1 / MULTI_TOUCH_PINCH_MIN_RATIO && factor < MULTI_TOUCH_PINCH_MIN_RATIO) {
    return 1;
  }
  return factor;
}
