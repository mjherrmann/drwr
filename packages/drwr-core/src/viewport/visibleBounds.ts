/**
 * Compute the world-space rectangle visible inside a screen-sized viewport.
 */

import { screenToWorld, type ViewportTransform } from "../geometry";
import type { Rect } from "../types";

/** World bounds corresponding to the canvas `[0, width] × [0, height]` screen area. */
export function computeVisibleWorldBounds(
  width: number,
  height: number,
  transform: ViewportTransform,
): Rect {
  const topLeft = screenToWorld({ x: 0, y: 0 }, transform);
  const bottomRight = screenToWorld({ x: width, y: height }, transform);
  const minX = Math.min(topLeft.x, bottomRight.x);
  const minY = Math.min(topLeft.y, bottomRight.y);
  const maxX = Math.max(topLeft.x, bottomRight.x);
  const maxY = Math.max(topLeft.y, bottomRight.y);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
