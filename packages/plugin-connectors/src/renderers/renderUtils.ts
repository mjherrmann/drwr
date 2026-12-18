/**
 * Shared style helpers for connector renderers, plus arrow-head and label drawing.
 */

import {
  arrowHeadSvgPath,
  drawArrowHeadCanvas,
  effectiveLabelFontFamily,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  effectiveLabelVerticalAdjust,
  labelCanvasFont,
  strokeDashPattern,
  strokeDashSvgAttr,
  type ArrowHeadShape,
  type ConnectorId,
  type ConnectorRecord,
  type DiagramLabel,
  type Point,
} from "@drwr/core";

export const SVG_NS = "http://www.w3.org/2000/svg";

const CONNECTOR_LABEL_PAD_X = 4;
const CONNECTOR_LABEL_PAD_Y = 2;
/** SVG keeps the CSS var so light/dark scheme changes update without a repaint hook. */
const CONNECTOR_LABEL_BACKING_SVG = "var(--diagram-canvas-bg, #ffffff)";
const CONNECTOR_LABEL_BACKING_FALLBACK_LIGHT = "#fafafa";
const CONNECTOR_LABEL_BACKING_FALLBACK_DARK = "#26262a";

function estimateLabelTextWidth(text: string, labelFontSize: number): number {
  return text.length * labelFontSize * 0.6;
}

/**
 * Canvas 2D cannot paint CSS `var(...)` values — resolve `--diagram-canvas-bg`
 * (same token as the diagram host) to a concrete color.
 */
function connectorLabelBackingCanvasFill(): string {
  if (typeof document !== "undefined") {
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue("--diagram-canvas-bg")
      .trim();
    if (value !== "") return value;
  }
  const prefersDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return prefersDark
    ? CONNECTOR_LABEL_BACKING_FALLBACK_DARK
    : CONNECTOR_LABEL_BACKING_FALLBACK_LIGHT;
}

function connectorLabelBackingRect(
  text: string,
  centerX: number,
  centerY: number,
  labelFontSize: number,
  measuredWidth?: number,
): { x: number; y: number; width: number; height: number } {
  const textWidth = measuredWidth ?? estimateLabelTextWidth(text, labelFontSize);
  const width = textWidth + CONNECTOR_LABEL_PAD_X * 2;
  const height = labelFontSize + CONNECTOR_LABEL_PAD_Y * 2;
  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
  };
}

export function applySvgConnectorStyle(
  element: SVGElement,
  connector: ConnectorRecord,
  strokeWidth: number,
): void {
  element.setAttribute("fill", "none");
  element.setAttribute("stroke", connector.style.stroke);
  element.setAttribute("stroke-width", String(strokeWidth));
  element.setAttribute("opacity", String(connector.style.opacity));
  const dash = strokeDashSvgAttr(connector.style.strokeDasharray);
  if (dash !== null) {
    element.setAttribute("stroke-dasharray", dash);
  }
}

export function applyCanvasConnectorStyle(
  ctx: CanvasRenderingContext2D,
  connector: ConnectorRecord,
  strokeWidth: number,
): void {
  ctx.strokeStyle = connector.style.stroke;
  ctx.lineWidth = strokeWidth;
  ctx.globalAlpha = connector.style.opacity;
  ctx.setLineDash([...strokeDashPattern(connector.style.strokeDasharray)]);
}

function applySvgArrowHeadStyle(
  element: SVGElement,
  stroke: string,
  strokeWidth: number,
  opacity: number,
): void {
  element.setAttribute("fill", stroke);
  element.setAttribute("stroke", stroke);
  element.setAttribute("stroke-width", String(strokeWidth));
  // Round join avoids a long miter spike past the filled tip (visible at high zoom).
  element.setAttribute("stroke-linejoin", "round");
  element.setAttribute("opacity", String(opacity));
}

/** Draw an arrow head into an SVG connector group (polygon or circle). */
export function drawSvgArrowHead(
  group: SVGGElement,
  shape: ArrowHeadShape,
  stroke: string,
  strokeWidth: number,
  opacity = 1,
): void {
  if (shape.circle !== undefined) {
    const circle = group.ownerDocument.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", String(shape.circle.center.x));
    circle.setAttribute("cy", String(shape.circle.center.y));
    circle.setAttribute("r", String(shape.circle.radius));
    applySvgArrowHeadStyle(circle, stroke, strokeWidth, opacity);
    group.appendChild(circle);
    return;
  }
  const d = arrowHeadSvgPath(shape);
  if (d.length === 0) return;
  const path = group.ownerDocument.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  applySvgArrowHeadStyle(path, stroke, strokeWidth, opacity);
  group.appendChild(path);
}

/** Draw a connector label with backing halo and centered text (SVG). */
export function drawSvgConnectorLabel(
  group: SVGGElement,
  _connectorId: ConnectorId,
  label: DiagramLabel,
  at: Point,
  labelFontSize: number,
  labelColor: string,
): void {
  if (label.text.length === 0) return;
  const x = at.x + (label.offset?.x ?? 0);
  const y = at.y + (label.offset?.y ?? 0) + effectiveLabelVerticalAdjust(label);
  const labelOpacity = effectiveLabelOpacity(label);
  const fontFamily = effectiveLabelFontFamily(label);
  const fontWeight = effectiveLabelFontWeight(label);

  const text = group.ownerDocument.createElementNS(SVG_NS, "text");
  text.setAttribute("x", String(x));
  text.setAttribute("y", String(y));
  text.setAttribute("font-size", String(labelFontSize));
  text.setAttribute("font-family", fontFamily);
  text.setAttribute("font-weight", String(fontWeight));
  text.setAttribute("fill", labelColor);
  text.setAttribute("fill-opacity", String(labelOpacity));
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("dominant-baseline", "middle");
  text.textContent = label.text;
  group.appendChild(text);

  const measuredWidth =
    typeof text.getBBox === "function" ? text.getBBox().width : undefined;
  const backing = connectorLabelBackingRect(label.text, x, y, labelFontSize, measuredWidth);
  const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(backing.x));
  rect.setAttribute("y", String(backing.y));
  rect.setAttribute("width", String(backing.width));
  rect.setAttribute("height", String(backing.height));
  rect.setAttribute("fill", CONNECTOR_LABEL_BACKING_SVG);
  rect.setAttribute("fill-opacity", String(labelOpacity));
  group.insertBefore(rect, text);
}

/** Draw an arrow head into a 2D canvas context. */
export function drawCanvasArrowHead(
  ctx: CanvasRenderingContext2D,
  shape: ArrowHeadShape,
  stroke: string,
  strokeWidth: number,
): void {
  drawArrowHeadCanvas(ctx, shape, stroke, strokeWidth);
}

/** Draw a connector label with backing halo and centered text (Canvas 2D). */
export function drawCanvasConnectorLabel(
  ctx: CanvasRenderingContext2D,
  _connectorId: ConnectorId,
  label: DiagramLabel,
  at: Point,
  labelFontSize: number,
  labelColor: string,
): void {
  if (label.text.length === 0) return;
  const x = at.x + (label.offset?.x ?? 0);
  const y = at.y + (label.offset?.y ?? 0) + effectiveLabelVerticalAdjust(label);
  const labelOpacity = effectiveLabelOpacity(label);
  const fontFamily = effectiveLabelFontFamily(label);
  const fontWeight = effectiveLabelFontWeight(label);
  ctx.save();
  ctx.font = labelCanvasFont(labelFontSize, fontFamily, fontWeight);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const measuredWidth =
    typeof ctx.measureText === "function"
      ? ctx.measureText(label.text).width
      : undefined;
  const backing = connectorLabelBackingRect(label.text, x, y, labelFontSize, measuredWidth);
  ctx.fillStyle = connectorLabelBackingCanvasFill();
  ctx.globalAlpha = labelOpacity;
  ctx.setLineDash([]);
  ctx.fillRect(backing.x, backing.y, backing.width, backing.height);
  ctx.fillStyle = labelColor;
  ctx.fillText(label.text, x, y);
  ctx.restore();
}
