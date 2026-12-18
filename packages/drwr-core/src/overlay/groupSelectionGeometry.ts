/**
 * Group selection overlay geometry — axis-aligned bounds handles for multi-select.
 */

import { TOUCH_HIT_MIN_RADIUS_PX } from "../config";
import { screenSizeToWorld } from "../geometry";
import type { Point, Rect } from "../types";

import {
  RESIZE_HANDLE_SIZE,
  type ResizeHandlePosition,
} from "../tools/resizeHandleGeometry";
import { ROTATION_HANDLE_OFFSET, ROTATION_HANDLE_RADIUS } from "../tools/rotationHandleGeometry";

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Eight resize handles on an axis-aligned group bounds rect. */
export function groupResizeHandlePositions(
  groupBounds: Rect,
): readonly ResizeHandlePosition[] {
  const { x, y, width, height } = groupBounds;
  const tl = { x, y };
  const tr = { x: x + width, y };
  const br = { x: x + width, y: y + height };
  const bl = { x, y: y + height };
  return [
    { id: "n", axis: "y", point: midpoint(tl, tr) },
    { id: "s", axis: "y", point: midpoint(bl, br) },
    { id: "e", axis: "x", point: midpoint(tr, br) },
    { id: "w", axis: "x", point: midpoint(tl, bl) },
    { id: "ne", axis: "both", point: tr },
    { id: "nw", axis: "both", point: tl },
    { id: "se", axis: "both", point: br },
    { id: "sw", axis: "both", point: bl },
  ];
}

/** Top edge midpoint of group bounds (rotation stem anchor). */
export function groupRotationHandleTopAnchor(groupBounds: Rect): Point {
  return {
    x: groupBounds.x + groupBounds.width / 2,
    y: groupBounds.y,
  };
}

/** World position of the group rotation affordance above the top edge. */
export function groupRotationHandlePosition(groupBounds: Rect, zoom = 1): Point {
  const anchor = groupRotationHandleTopAnchor(groupBounds);
  return { x: anchor.x, y: anchor.y - screenSizeToWorld(ROTATION_HANDLE_OFFSET, zoom) };
}

export function hitGroupResizeHandle(
  pointer: Point,
  groupBounds: Rect,
  zoom = 1,
): ResizeHandlePosition | null {
  const hitRadius = screenSizeToWorld(
    Math.max(RESIZE_HANDLE_SIZE, TOUCH_HIT_MIN_RADIUS_PX),
    zoom,
  );
  for (const handle of groupResizeHandlePositions(groupBounds)) {
    if (Math.hypot(pointer.x - handle.point.x, pointer.y - handle.point.y) <= hitRadius) {
      return handle;
    }
  }
  return null;
}

export function hitGroupRotationHandle(pointer: Point, groupBounds: Rect, zoom = 1): boolean {
  const handle = groupRotationHandlePosition(groupBounds, zoom);
  const hitRadius = screenSizeToWorld(
    Math.max(ROTATION_HANDLE_RADIUS, TOUCH_HIT_MIN_RADIUS_PX),
    zoom,
  );
  return Math.hypot(pointer.x - handle.x, pointer.y - handle.y) <= hitRadius;
}
