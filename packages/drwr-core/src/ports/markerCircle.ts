/**
 * Circumscribed-AABB circle used as the port-marker manifold for polygon
 * silhouettes. Shape-corner rays define arc splits; equal-chord outline samples
 * map to circle markers via center → sample rays.
 */

import type { Point, Rect } from "../types";

const EPS = 1e-9;

/** Radius of the circle through the AABB corners, centered at the node center. */
export function markerCircleRadius(bounds: Pick<Rect, "width" | "height">): number {
  return Math.hypot(bounds.width / 2, bounds.height / 2);
}

/** Node-local center of the marker circle / Base_Bounds. */
export function nodeLocalCenter(bounds: Pick<Rect, "width" | "height">): Point {
  return { x: bounds.width / 2, y: bounds.height / 2 };
}

/**
 * Point on the marker circle in the direction from `center` through `through`.
 * Degenerate `through === center` falls back to +X on the circle.
 */
export function pointOnMarkerCircle(
  center: Point,
  radius: number,
  through: Point,
): Point {
  const dx = through.x - center.x;
  const dy = through.y - center.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS || !(radius > 0)) {
    return { x: center.x + radius, y: center.y };
  }
  return {
    x: center.x + (dx / len) * radius,
    y: center.y + (dy / len) * radius,
  };
}

/** Marker on the circumcircle of `bounds` along the ray center → `through`. */
export function markerOnCircumcircle(
  bounds: Pick<Rect, "width" | "height">,
  through: Point,
): Point {
  const center = nodeLocalCenter(bounds);
  return pointOnMarkerCircle(center, markerCircleRadius(bounds), through);
}
