/**
 * Rotation handle geometry — world-space position and pointer angle helpers.
 *
 * Offset and selection padding are screen-constant via zoom (and independent of
 * node scale) so the affordance stays a fixed distance from the selection box.
 */

import { TOUCH_HIT_MIN_RADIUS_PX } from "../config";
import { mapLocalToWorld, normalizeAngle, screenSizeToWorld } from "../geometry";
import type { NodeRecord, Point } from "../types";

import { selectionPadLocal } from "./selectionGeometry";

/** Distance from selection top edge to rotation handle center (screen px). */
export const ROTATION_HANDLE_OFFSET = 28;
export const ROTATION_HANDLE_RADIUS = 12;

/** Local Y inset that yields `screenPx` world distance after node scaleY. */
function localYForScreenPx(node: NodeRecord, screenPx: number, zoom: number): number {
  return screenSizeToWorld(screenPx, zoom) / Math.abs(node.scaleY);
}

/** World position of the top edge midpoint (connector anchor for the rotation affordance). */
export function rotationHandleTopAnchor(node: NodeRecord, zoom = 1, gridUnit = 0): Point {
  const { padY } = selectionPadLocal(node, zoom, gridUnit);
  const topLocal = { x: node.bounds.width / 2, y: -padY };
  return mapLocalToWorld(topLocal, node);
}

/** World position of the rotation affordance above the oriented top edge. */
export function rotationHandlePosition(node: NodeRecord, zoom = 1, gridUnit = 0): Point {
  const { padY } = selectionPadLocal(node, zoom, gridUnit);
  const offsetLocal = localYForScreenPx(node, ROTATION_HANDLE_OFFSET, zoom);
  const topLocal = {
    x: node.bounds.width / 2,
    y: -padY - offsetLocal,
  };
  return mapLocalToWorld(topLocal, node);
}

/** Pointer angle in degrees with 0° aligned to "up" (unrotated top edge). */
export function pointerAngleDeg(pointer: Point, center: Point): number {
  const rad = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  return normalizeAngle((rad * 180) / Math.PI + 90);
}

export function distanceBetweenPoints(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function hitRotationHandle(pointer: Point, node: NodeRecord, zoom = 1, gridUnit = 0): boolean {
  const hitRadius = screenSizeToWorld(
    Math.max(ROTATION_HANDLE_RADIUS, TOUCH_HIT_MIN_RADIUS_PX),
    zoom,
  );
  return distanceBetweenPoints(pointer, rotationHandlePosition(node, zoom, gridUnit)) <= hitRadius;
}
