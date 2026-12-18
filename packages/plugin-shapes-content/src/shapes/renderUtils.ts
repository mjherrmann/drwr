/**
 * Minimal drawing helpers for content shape renderers.
 */

import {
  effectiveDiagramDefaults,
  effectiveLabelFontSize,
  localStrokeDashPattern,
  localStrokeWidth,
  strokeDashPattern,
  strokeDashSvgAttr,
  type DiagramDocument,
  type NodeRecord,
} from "@drwr/core";

export const SVG_NS = "http://www.w3.org/2000/svg";
export const XHTML_NS = "http://www.w3.org/1999/xhtml";

export function nodeRenderMetrics(
  node: NodeRecord,
  document: Pick<DiagramDocument, "defaults">,
): { readonly strokeWidth: number; readonly labelFontSize: number } {
  const fallback = effectiveDiagramDefaults(document);
  return {
    strokeWidth: node.style.strokeWidth,
    labelFontSize: effectiveLabelFontSize(node.label, fallback.labelFontSize),
  };
}

export function applySvgShapeStyle(
  element: SVGElement,
  node: NodeRecord,
  strokeWidth: number,
): void {
  element.setAttribute("fill", node.style.fill);
  element.setAttribute("stroke", node.style.stroke);
  element.setAttribute("stroke-width", String(strokeWidth));
  element.setAttribute("vector-effect", "non-scaling-stroke");
  element.setAttribute("fill-opacity", String(node.style.fillOpacity));
  element.setAttribute("stroke-opacity", String(node.style.strokeOpacity));
  const dash = strokeDashSvgAttr(node.style.strokeDasharray);
  if (dash !== null) {
    element.setAttribute("stroke-dasharray", dash);
  }
}

export function applyCanvasShapeStyle(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
): void {
  ctx.fillStyle = node.style.fill;
  ctx.strokeStyle = node.style.stroke;
  ctx.lineWidth = localStrokeWidth(strokeWidth, node.scaleX, node.scaleY);
  ctx.setLineDash([
    ...localStrokeDashPattern(node.style.strokeDasharray, node.scaleX, node.scaleY),
  ]);
}

/**
 * Stroke the current path with world-space width and dash (SVG non-scaling-stroke parity).
 * See plugin-shapes-basic `strokeCanvasShape` for the scale-undo rationale.
 */
export function strokeCanvasShape(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
  strokeOpacity: number = node.style.strokeOpacity,
): void {
  ctx.save();
  const sx = node.scaleX !== 0 ? node.scaleX : 1;
  const sy = node.scaleY !== 0 ? node.scaleY : 1;
  if (sx !== 1 || sy !== 1) {
    const px = node.bounds.width / 2;
    const py = node.bounds.height / 2;
    ctx.translate(px, py);
    ctx.scale(1 / sx, 1 / sy);
    ctx.translate(-px, -py);
  }
  ctx.strokeStyle = node.style.stroke;
  ctx.lineWidth = strokeWidth;
  ctx.setLineDash([...strokeDashPattern(node.style.strokeDasharray)]);
  ctx.globalAlpha = strokeOpacity;
  ctx.stroke();
  ctx.restore();
}

/** Fill then stroke with independent fill/stroke opacity (PNG / canvas export path). */
export function strokeAndFillPath(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
  draw: () => void,
): void {
  ctx.fillStyle = node.style.fill;
  draw();
  ctx.globalAlpha = node.style.fillOpacity;
  ctx.fill();
  strokeCanvasShape(ctx, node, strokeWidth);
  ctx.globalAlpha = 1;
}

/** fillRect / strokeRect with independent fill/stroke opacity. */
export function strokeAndFillRect(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  ctx.fillStyle = node.style.fill;
  ctx.globalAlpha = node.style.fillOpacity;
  ctx.fillRect(x, y, width, height);
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  strokeCanvasShape(ctx, node, strokeWidth);
  ctx.globalAlpha = 1;
}
