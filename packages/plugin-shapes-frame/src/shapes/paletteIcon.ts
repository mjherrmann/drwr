/**
 * Crop-style frame glyph for the Common palette tile.
 *
 * A white inner square with four stroke lines that overhang the corners slightly
 * (artboard / crop marks) so the thumb reads as Frame, not Square. Canvas
 * placement still uses the plain AABB renderer.
 */

import {
  PALETTE_SHAPE_STROKE_VAR,
  type NodeRecord,
} from "@drwr/core";

import { SVG_NS } from "./renderUtils";

const PALETTE_STROKE = `var(${PALETTE_SHAPE_STROKE_VAR}, #52525b)`;
/** Matches frame canvas fill (`FRAME_DEFAULT_FILL`). */
const FRAME_ICON_FILL = "#ffffff";

/** Fraction of the shorter side used as corner overhang. */
const OVERHANG_RATIO = 0.1;

/** Draw the palette-only frame icon into a Node_Shape_Group local root. */
export function drawFramePaletteIcon(group: SVGGElement, node: NodeRecord): void {
  const { width: w, height: h } = node.bounds;
  const overhang = Math.min(w, h) * OVERHANG_RATIO;
  const left = overhang;
  const right = w - overhang;
  const top = overhang;
  const bottom = h - overhang;
  const innerW = right - left;
  const innerH = bottom - top;

  const fill = group.ownerDocument.createElementNS(SVG_NS, "rect");
  fill.setAttribute("x", String(left));
  fill.setAttribute("y", String(top));
  fill.setAttribute("width", String(innerW));
  fill.setAttribute("height", String(innerH));
  fill.setAttribute("fill", FRAME_ICON_FILL);
  fill.setAttribute("stroke", "none");
  fill.setAttribute("data-frame-palette-icon", "fill");
  group.appendChild(fill);

  const segments: ReadonlyArray<readonly [number, number, number, number]> = [
    [left, 0, left, h],
    [right, 0, right, h],
    [0, top, w, top],
    [0, bottom, w, bottom],
  ];

  for (const [x1, y1, x2, y2] of segments) {
    const line = group.ownerDocument.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", String(x1));
    line.setAttribute("y1", String(y1));
    line.setAttribute("x2", String(x2));
    line.setAttribute("y2", String(y2));
    line.setAttribute("stroke", PALETTE_STROKE);
    line.setAttribute("stroke-width", "1.75");
    line.setAttribute("stroke-linecap", "square");
    line.setAttribute("vector-effect", "non-scaling-stroke");
    line.setAttribute("fill", "none");
    line.setAttribute("data-frame-palette-icon", "line");
    group.appendChild(line);
  }
}
