/**
 * Selection overlay geometry — padded bounds for selection chrome.
 *
 * The selection box and its handles sit outside the shape bounds so connector
 * port magnets on the perimeter do not collide with resize handles. Padding is
 * screen-constant via zoom (and independent of node scale) so chrome stays a
 * fixed on-screen gap (~four cursor widths). When a grid unit is provided the
 * world-space padding is rounded up to the nearest grid multiple so the
 * selection box edges align to the grid at any zoom level.
 *
 * The box is the padded local AABB transformed with the node (axis-aligned when
 * rotation is 0) — not the shape silhouette — so diamonds and other polygons
 * keep an upright rectangular frame.
 */

import { SELECTION_BOX_PADDING } from "../config";
import {
  applyMatrix,
  buildNodeTransformMatrix,
  screenSizeToWorld,
} from "../geometry";
import type { NodeRecord, Point } from "../types";

export { SELECTION_BOX_PADDING };

/**
 * Minimum zoom factor for selection padding scaling. Below this zoom the
 * padding floors so resize handles remain hittable and port clearance is kept.
 */
const SELECTION_PAD_ZOOM_FLOOR = 0.5;

/**
 * Local-space padding that yields at least `SELECTION_BOX_PADDING` screen px
 * after the node's scale is applied (zoom-converted to world first).
 *
 * At low zoom levels (< 1) the effective screen padding is reduced
 * proportionally (floored at {@link SELECTION_PAD_ZOOM_FLOOR}) so the
 * selection box does not dominate small shapes visually while still clearing
 * port magnets and keeping handles hittable.
 *
 * When `gridUnit` is provided the world-space padding is rounded up to the
 * nearest grid multiple so the selection box sits on grid lines (for axis-
 * aligned shapes whose bounds are already grid-aligned).
 */
export function selectionPadLocal(
  node: NodeRecord,
  zoom = 1,
  gridUnit = 0,
): { readonly padX: number; readonly padY: number } {
  const zoomFactor = Math.max(SELECTION_PAD_ZOOM_FLOOR, Math.min(zoom, 1));
  let pad = screenSizeToWorld(SELECTION_BOX_PADDING * zoomFactor, zoom);
  if (gridUnit > 0) {
    pad = Math.ceil(pad / gridUnit) * gridUnit;
  }
  return {
    padX: pad / Math.abs(node.scaleX),
    padY: pad / Math.abs(node.scaleY),
  };
}

/** Selection-box corners from the padded local AABB in world space. */
export function getSelectionCorners(node: NodeRecord, zoom = 1, gridUnit = 0): readonly Point[] {
  const { padX, padY } = selectionPadLocal(node, zoom, gridUnit);
  const w = node.bounds.width;
  const h = node.bounds.height;
  const matrix = buildNodeTransformMatrix(node);
  const localCorners: readonly Point[] = [
    { x: -padX, y: -padY },
    { x: w + padX, y: -padY },
    { x: w + padX, y: h + padY },
    { x: -padX, y: h + padY },
  ];
  return localCorners.map((corner) => applyMatrix(matrix, corner));
}
