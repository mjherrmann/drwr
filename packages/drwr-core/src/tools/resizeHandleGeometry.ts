/**
 * Resize handle geometry — eight handles on the transformed bounding box.
 *
 * When a single node is selected, Touch_Port_Reveal places connect magnets on
 * the same mid-edges as the N/E/S/W handles. Mid-edge resize is suppressed in
 * that mode so connect and corner/rotation transform do not fight (Req 7.4).
 */

import { TOUCH_HIT_MIN_RADIUS_PX } from "../config";
import { screenSizeToWorld } from "../geometry";
import type { NodeRecord, Point, ScaleAxis } from "../types";

import { getSelectionCorners } from "./selectionGeometry";

export const RESIZE_HANDLE_SIZE = 8;

export type ResizeHandleId = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface ResizeHandlePosition {
  readonly id: ResizeHandleId;
  readonly axis: ScaleAxis;
  readonly point: Point;
}

export interface HitResizeHandleOptions {
  /** When false, skip N/E/S/W so connect magnets own mid-edges. Default true. */
  readonly includeCardinal?: boolean;
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** True for edge-midpoint handles that share geometry with cardinal ports. */
export function isCardinalResizeHandleId(id: ResizeHandleId): boolean {
  return id === "n" || id === "s" || id === "e" || id === "w";
}

/** Eight resize handles derived from transformed corners. */
export function resizeHandlePositions(
  node: NodeRecord,
  zoom = 1,
  gridUnit = 0,
): readonly ResizeHandlePosition[] {
  const corners = getSelectionCorners(node, zoom, gridUnit);
  const tl = corners[0]!;
  const tr = corners[1]!;
  const br = corners[2]!;
  const bl = corners[3]!;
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

/** Corner-only handles for single-node selection while ports own mid-edges. */
export function cornerResizeHandlePositions(
  node: NodeRecord,
  zoom = 1,
  gridUnit = 0,
): readonly ResizeHandlePosition[] {
  return resizeHandlePositions(node, zoom, gridUnit).filter((handle) => !isCardinalResizeHandleId(handle.id));
}

export function hitResizeHandle(
  pointer: Point,
  node: NodeRecord,
  zoom = 1,
  options: HitResizeHandleOptions = {},
  gridUnit = 0,
): ResizeHandlePosition | null {
  const includeCardinal = options.includeCardinal ?? true;
  const hitRadius = screenSizeToWorld(
    Math.max(RESIZE_HANDLE_SIZE, TOUCH_HIT_MIN_RADIUS_PX),
    zoom,
  );
  for (const handle of resizeHandlePositions(node, zoom, gridUnit)) {
    if (!includeCardinal && isCardinalResizeHandleId(handle.id)) continue;
    if (Math.hypot(pointer.x - handle.point.x, pointer.y - handle.point.y) <= hitRadius) {
      return handle;
    }
  }
  return null;
}
