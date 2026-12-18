/**
 * Minimal 2D vector helpers used by the routing engines.
 *
 * Points are treated as immutable value objects; every helper returns a new
 * `Point` rather than mutating its inputs.
 */

import type { Point } from "@drwr/core";

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function subtract(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v: Point, factor: number): Point {
  return { x: v.x * factor, y: v.y * factor };
}

export function length(v: Point): number {
  return Math.hypot(v.x, v.y);
}

/**
 * Unit vector in the direction of `v`. Returns `fallback` (default `(0, 0)`)
 * when `v` is degenerate (zero length), so callers never divide by zero.
 */
export function normalize(v: Point, fallback: Point = { x: 0, y: 0 }): Point {
  const len = length(v);
  if (len < 1e-9) return fallback;
  return { x: v.x / len, y: v.y / len };
}
