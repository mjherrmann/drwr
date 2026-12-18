/**
 * Shared drawing helpers for basic shape renderers, including node labels.
 *
 * Labels draw in node-local space inside the Node_Shape_Group inner group so they
 * rotate with the node. Typography uses world font size plus an inverse scale so
 * glyphs keep aspect when the shape is resized non-uniformly.
 */

import {
  createCanvasLabelMetrics,
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  canvasTextAlign,
  isEditingNodeLabel,
  labelCanvasFont,
  labelCounterScale,
  layoutNodeLabelBlock,
  localStrokeWidth,
  localStrokeDashPattern,
  strokeDashPattern,
  strokeDashSvgAttr,
  svgTextAnchor,
  type DiagramDocument,
  type LabelEditTarget,
  type NodeRecord,
} from "@drwr/core";

export const SVG_NS = "http://www.w3.org/2000/svg";

/** Per-node stroke width, label font size/family/weight, and label color for rendering. */
export function nodeRenderMetrics(
  node: NodeRecord,
  document: Pick<DiagramDocument, "defaults">,
): {
  readonly strokeWidth: number;
  readonly labelFontSize: number;
  readonly labelFontFamily: string;
  readonly labelFontWeight: number;
  readonly labelColor: string;
} {
  const fallback = effectiveDiagramDefaults(document);
  return {
    strokeWidth: node.style.strokeWidth,
    labelFontSize: effectiveLabelFontSize(node.label, fallback.labelFontSize),
    labelFontFamily: effectiveLabelFontFamily(node.label, fallback.labelFontFamily),
    labelFontWeight: effectiveLabelFontWeight(node.label, fallback.labelFontWeight),
    labelColor: effectiveLabelColor(node.label, fallback.labelColor),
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
 * Stroke the current path with world-space width and dash, matching SVG
 * `vector-effect="non-scaling-stroke"`. Path geometry is built under the node
 * scale; this temporarily undoes that scale so horizontal and vertical dashes
 * stay equal on screen.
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

function appendSvgWithLabelCounterScale(
  group: SVGGElement,
  node: NodeRecord,
  anchorX: number,
  anchorY: number,
  content: SVGElement,
): void {
  const counter = labelCounterScale(node.scaleX, node.scaleY);
  if (counter.scaleX === 1 && counter.scaleY === 1) {
    group.appendChild(content);
    return;
  }
  const wrapper = group.ownerDocument.createElementNS(SVG_NS, "g");
  wrapper.setAttribute(
    "transform",
    `translate(${anchorX}, ${anchorY}) scale(${counter.scaleX}, ${counter.scaleY}) translate(${-anchorX}, ${-anchorY})`,
  );
  wrapper.appendChild(content);
  group.appendChild(wrapper);
}

/** Draw the node's label in Base_Bounds (SVG). */
export function drawSvgNodeLabel(
  group: SVGGElement,
  node: NodeRecord,
  labelFontSize: number,
  labelColor: string,
  labelEditTarget?: LabelEditTarget | null,
): void {
  if (isEditingNodeLabel(labelEditTarget, node.id)) return;
  if (node.label.text.length === 0) return;

  const fontFamily = effectiveLabelFontFamily(node.label);
  const fontWeight = effectiveLabelFontWeight(node.label);
  const metrics = createCanvasLabelMetrics(labelFontSize, fontFamily, fontWeight);
  const layout = layoutNodeLabelBlock(node, labelFontSize, metrics);
  if (layout.lines.length === 0) return;

  const text = group.ownerDocument.createElementNS(SVG_NS, "text");
  text.setAttribute("font-size", String(labelFontSize));
  text.setAttribute("font-family", fontFamily);
  text.setAttribute("font-weight", String(fontWeight));
  text.setAttribute("fill", labelColor);
  text.setAttribute("fill-opacity", String(effectiveLabelOpacity(node.label)));
  text.setAttribute("text-anchor", svgTextAnchor(layout.horizontalAlign));
  text.setAttribute("dominant-baseline", "text-before-edge");

  for (let i = 0; i < layout.lines.length; i++) {
    const tspan = group.ownerDocument.createElementNS(SVG_NS, "tspan");
    tspan.setAttribute("x", String(layout.x));
    // Absolute y per line — avoids dy accumulation quirks shifting the first line.
    tspan.setAttribute("y", String(layout.startY + i * layout.lineHeight));
    tspan.textContent = layout.lines[i]!;
    text.appendChild(tspan);
  }

  appendSvgWithLabelCounterScale(group, node, layout.x, layout.startY, text);
}

/** Draw the node's label in Base_Bounds (Canvas 2D). */
export function drawCanvasNodeLabel(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  labelFontSize: number,
  labelColor: string,
  labelEditTarget?: LabelEditTarget | null,
): void {
  if (isEditingNodeLabel(labelEditTarget, node.id)) return;
  if (node.label.text.length === 0) return;

  const fontFamily = effectiveLabelFontFamily(node.label);
  const fontWeight = effectiveLabelFontWeight(node.label);
  ctx.save();
  ctx.font = labelCanvasFont(labelFontSize, fontFamily, fontWeight);
  const metrics = createCanvasLabelMetrics(labelFontSize, fontFamily, fontWeight);
  const layout = layoutNodeLabelBlock(node, labelFontSize, metrics);
  if (layout.lines.length === 0) {
    ctx.restore();
    return;
  }

  const counter = labelCounterScale(node.scaleX, node.scaleY);
  if (counter.scaleX !== 1 || counter.scaleY !== 1) {
    ctx.translate(layout.x, layout.startY);
    ctx.scale(counter.scaleX, counter.scaleY);
    ctx.translate(-layout.x, -layout.startY);
  }
  ctx.fillStyle = labelColor;
  ctx.textAlign = canvasTextAlign(layout.horizontalAlign);
  ctx.textBaseline = "top";
  ctx.globalAlpha = effectiveLabelOpacity(node.label);
  ctx.setLineDash([]);

  for (let i = 0; i < layout.lines.length; i++) {
    ctx.fillText(layout.lines[i]!, layout.x, layout.startY + i * layout.lineHeight);
  }

  ctx.restore();
}
