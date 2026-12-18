/**
 * Grid math: snapping world points to the nearest grid intersection and
 * enumerating grid-line coordinates across a visible range (Requirement 6.5).
 */

import { GRID_ZOOM_SCALE_MAX, GRID_ZOOM_SCALE_MIN } from "../config";
import { computeTransformOverlayRect } from "../render/transformOverlay";
import type { NodeRecord, Point, Rect } from "../types";
import { normalizeAngle } from "./rotation";

/**
 * Collapse a signed `-0` to a plain `0`. Rounding a small negative coordinate
 * (e.g. `Math.round(-0.3)`) yields `-0`, which is numerically equal to `0` but
 * leaks through `Object.is`/`%` and produces surprising `-0` grid coordinates.
 */
function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Derive the zoom-adaptive grid spacing from the persisted base unit and viewport
 * zoom. Scales by powers of two until on-screen cell size stays within the
 * configured floor/ceiling band.
 */
export function computeEffectiveGridUnit(baseUnit: number, zoom: number): number {
  if (baseUnit <= 0 || zoom <= 0) return baseUnit;
  const minScreenPx = baseUnit * GRID_ZOOM_SCALE_MIN;
  const maxScreenPx = baseUnit * GRID_ZOOM_SCALE_MAX;
  let effective = baseUnit;
  while (effective * zoom < minScreenPx) effective *= 2;
  while (effective * zoom > maxScreenPx) effective /= 2;
  return effective;
}

/** Round `value` to the nearest multiple of `gridUnit`, never returning `-0`. */
export function snapScalar(value: number, gridUnit: number): number {
  return normalizeZero(Math.round(value / gridUnit) * gridUnit);
}

/** Round each coordinate of `point` to the nearest multiple of `gridUnit`. */
export function snapPoint(point: Point, gridUnit: number): Point {
  return {
    x: snapScalar(point.x, gridUnit),
    y: snapScalar(point.y, gridUnit),
  };
}

/**
 * All grid-line coordinates that are multiples of `gridUnit` within the inclusive
 * range `[min, max]`, in ascending order. Returns an empty array when the range
 * is empty or `gridUnit` is non-positive.
 */
export function gridLineRange(min: number, max: number, gridUnit: number): readonly number[] {
  if (gridUnit <= 0 || max < min) return [];
  const lines: number[] = [];
  const start = Math.ceil(min / gridUnit);
  const end = Math.floor(max / gridUnit);
  for (let i = start; i <= end; i += 1) {
    // Collapse the `-0` that arises when `i` is `-0` to a plain `0`.
    lines.push(normalizeZero(i * gridUnit));
  }
  return lines;
}

/** Snap a rectangle's top-left to the grid; preserve width and height. */
export function snapRectOrigin(rect: Rect, gridUnit: number): Rect {
  if (gridUnit <= 0) return rect;
  const origin = snapPoint({ x: rect.x, y: rect.y }, gridUnit);
  return { ...rect, x: origin.x, y: origin.y };
}

/** Snap `width` and `height` to the nearest multiples of `gridUnit`. */
export function snapRectDimensions(
  rect: Pick<Rect, "width" | "height">,
  gridUnit: number,
): Pick<Rect, "width" | "height"> {
  if (gridUnit <= 0) return rect;
  return {
    width: snapScalar(rect.width, gridUnit),
    height: snapScalar(rect.height, gridUnit),
  };
}

/** True when all four rect corners lie on grid intersections. */
export function isRectCornerSnappedToGrid(rect: Rect, gridUnit: number): boolean {
  if (gridUnit <= 0) return true;
  const onGrid = (value: number): boolean =>
    Math.abs(value / gridUnit - Math.round(value / gridUnit)) < 1e-9;
  return (
    onGrid(rect.x) &&
    onGrid(rect.y) &&
    onGrid(rect.x + rect.width) &&
    onGrid(rect.y + rect.height)
  );
}

/**
 * Translation delta that moves a node's transform-overlay AABB origin onto the
 * nearest grid intersection.
 */
export function snapNodeAabbTranslationDelta(
  node: NodeRecord,
  gridUnit: number,
): { readonly dx: number; readonly dy: number } {
  if (gridUnit <= 0) return { dx: 0, dy: 0 };
  const aabb = computeTransformOverlayRect(node);
  const snappedOrigin = snapPoint({ x: aabb.x, y: aabb.y }, gridUnit);
  return { dx: snappedOrigin.x - aabb.x, dy: snappedOrigin.y - aabb.y };
}

/** Snap an angle to the nearest multiple of `stepDeg` in `[0, 360)`. */
export function snapAngleToStep(degrees: number, stepDeg: number): number {
  if (stepDeg <= 0) return normalizeAngle(degrees);
  return normalizeAngle(Math.round(degrees / stepDeg) * stepDeg);
}
