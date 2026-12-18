/**
 * Local AABB stroke/fill + outside-top label renderers for frame nodes.
 *
 * Frames have no corner radius. Label placement uses core layout helpers so
 * outside-top-left stays consistent with other shapes.
 */

import {
  canvasTextAlign,
  createCanvasLabelMetrics,
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  isEditingNodeLabel,
  labelCanvasFont,
  labelCounterScale,
  layoutNodeLabelBlock,
  strokeDashPattern,
  strokeDashSvgAttr,
  svgTextAnchor,
  type DiagramDocument,
  type LabelEditTarget,
  type NodeRecord,
  type NodeTypeDefinition,
} from "@drwr/core";

export const SVG_NS = "http://www.w3.org/2000/svg";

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

function strokeCanvasShape(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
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
  ctx.globalAlpha = node.style.strokeOpacity;
  ctx.stroke();
  ctx.restore();
}

function strokeAndFillRect(
  ctx: CanvasRenderingContext2D,
  node: NodeRecord,
  strokeWidth: number,
  width: number,
  height: number,
): void {
  ctx.fillStyle = node.style.fill;
  ctx.globalAlpha = node.style.fillOpacity;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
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
    tspan.setAttribute("y", String(layout.startY + i * layout.lineHeight));
    tspan.textContent = layout.lines[i]!;
    text.appendChild(tspan);
  }

  appendSvgWithLabelCounterScale(group, node, layout.x, layout.startY, text);
}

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

/** SVG / canvas / JSON triad for plain AABB frames (no corner radius). */
export function createFrameAabbRenderers(): NodeTypeDefinition["renderers"] {
  return {
    svg: {
      drawLocal(group, node, localCtx): void {
        const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
          node,
          localCtx.document,
        );
        const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", "0");
        rect.setAttribute("width", String(node.bounds.width));
        rect.setAttribute("height", String(node.bounds.height));
        applySvgShapeStyle(rect, node, strokeWidth);
        group.appendChild(rect);
        drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
      },
    },
    canvas2d: {
      drawLocal(ctx, node, localCtx): void {
        const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
          node,
          localCtx.document,
        );
        strokeAndFillRect(ctx, node, strokeWidth, node.bounds.width, node.bounds.height);
        drawCanvasNodeLabel(ctx, node, labelFontSize, labelColor, localCtx.labelEditTarget);
      },
    },
    json: {
      serialize(): Record<string, unknown> {
        return {};
      },
      deserialize(): Partial<NodeRecord> {
        return {};
      },
    },
  };
}
