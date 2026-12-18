/**
 * Transform overlay geometry and shared style for render backends.
 */

import {
  PERIMETER_GUIDE_DASH,
  PERIMETER_GUIDE_OPACITY,
  PERIMETER_GUIDE_STROKE,
  PERIMETER_GUIDE_STROKE_WIDTH,
  SNAP_GUIDE_DASH,
  SNAP_GUIDE_OPACITY,
  SNAP_GUIDE_STROKE,
  SNAP_GUIDE_STROKE_WIDTH,
  TRANSFORM_OVERLAY_DASH,
  TRANSFORM_OVERLAY_OPACITY,
  TRANSFORM_OVERLAY_STROKE,
  TRANSFORM_OVERLAY_STROKE_WIDTH,
} from "../config";
import { boundingBoxOfPoints } from "../geometry/rect";
import { getTransformedCorners } from "../geometry/transform";
import type { NodeRecord, Rect } from "../types";

/** Shared dashed-overlay stroke style composed from platform config constants. */
export const TRANSFORM_OVERLAY_STYLE = {
  stroke: TRANSFORM_OVERLAY_STROKE,
  opacity: TRANSFORM_OVERLAY_OPACITY,
  dash: TRANSFORM_OVERLAY_DASH,
  strokeWidth: TRANSFORM_OVERLAY_STROKE_WIDTH,
} as const;

/**
 * Shared snap-guide stroke style (green `#22c55e`, dashed). Shown only when an
 * actual alignment snap fires; distinct from cyan perimeter and grey grid.
 */
export const SNAP_GUIDE_STYLE = {
  stroke: SNAP_GUIDE_STROKE,
  opacity: SNAP_GUIDE_OPACITY,
  dash: SNAP_GUIDE_DASH,
  strokeWidth: SNAP_GUIDE_STROKE_WIDTH,
} as const;

/**
 * Perimeter guide stroke style (cyan `#06b6d4`, dashed). Always shown during
 * drag on the 4 edges of the subject AABB.
 */
export const PERIMETER_GUIDE_STYLE = {
  stroke: PERIMETER_GUIDE_STROKE,
  opacity: PERIMETER_GUIDE_OPACITY,
  dash: PERIMETER_GUIDE_DASH,
  strokeWidth: PERIMETER_GUIDE_STROKE_WIDTH,
} as const;

/** Axis-aligned bounding box enclosing a node's transformed visual corners. */
export function computeTransformOverlayRect(node: NodeRecord): Rect {
  return boundingBoxOfPoints(getTransformedCorners(node));
}
