import type { DiagramLabel, SerializedNode, ShapeStyle } from "@drwr/core";

import { joinStyle } from "./xml";

/** Map a drwr node type + style + label chrome to a draw.io style string. */
export function buildNodeStyle(node: SerializedNode): string {
  const shape = shapeStyleForType(node.type, node.payload);
  const paint = paintStyle(node.style, node.type);
  const label = labelStyle(node.label);
  const rotation =
    node.rotation !== 0 && Number.isFinite(node.rotation)
      ? `rotation=${normalizeRotation(node.rotation)}`
      : "";
  return joinStyle(["html=1", "whiteSpace=wrap", shape, paint, label, rotation]);
}

function shapeStyleForType(type: string, payload: Record<string, unknown> | undefined): string {
  switch (type) {
    case "square":
    case "rectangle":
      return roundedFromPayload(payload);
    case "diamond":
      return "rhombus";
    case "circle":
      return "ellipse;aspect=fixed";
    case "cylinder":
      return "shape=cylinder3;size=15";
    case "triangle":
      return "shape=triangle";
    case "parallelogram":
      return "shape=parallelogram;perimeter=parallelogramPerimeter";
    case "pentagon":
      return "shape=mxgraph.basic.pentagon";
    case "hexagon":
      return "shape=hexagon";
    case "octagon":
      return "shape=mxgraph.basic.octagon";
    case "postit":
      return "shape=note;size=14;align=left;verticalAlign=top;spacingLeft=8;spacingTop=8";
    case "text":
      return "text;strokeColor=none;fillColor=none;align=center;verticalAlign=middle";
    case "frame":
      return "swimlane;startSize=26;horizontal=1;collapsible=0;container=1;resizeParent=1";
    case "image":
      return imageShapeStyle(payload);
    case "code-block":
      return "rounded=0;align=left;verticalAlign=top;spacingLeft=8;spacingTop=8;fontFamily=Courier New";
    case "stickman":
      return "shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;outlineConnect=0";
    default:
      return roundedFromPayload(payload);
  }
}

function roundedFromPayload(payload: Record<string, unknown> | undefined): string {
  const radius = readNumber(payload?.cornerRadius);
  if (radius === undefined || radius <= 0) return "rounded=0";
  // draw.io arcSize is percent of half the shorter side; approximate from world radius.
  return "rounded=1;arcSize=20";
}

function imageShapeStyle(payload: Record<string, unknown> | undefined): string {
  const src = typeof payload?.src === "string" ? payload.src : "";
  if (src.length === 0) {
    return "shape=image;verticalLabelPosition=bottom;verticalAlign=top";
  }
  // Percent-encode so `;` / `=` inside data URLs do not split the style string.
  return `shape=image;image=${encodeURIComponent(src)};verticalLabelPosition=bottom;verticalAlign=top`;
}

function paintStyle(style: ShapeStyle, type: string): string {
  if (type === "text") {
    return joinStyle([
      "fillColor=none",
      "strokeColor=none",
      opacityPart("opacity", style.fillOpacity),
    ]);
  }

  const parts: string[] = [
    `fillColor=${style.fill}`,
    `strokeColor=${style.stroke}`,
    `strokeWidth=${style.strokeWidth}`,
  ];

  if (isDashed(style.strokeDasharray)) {
    parts.push("dashed=1");
  }

  const fillOp = opacityPart("fillOpacity", style.fillOpacity);
  const strokeOp = opacityPart("strokeOpacity", style.strokeOpacity);
  if (fillOp) parts.push(fillOp);
  if (strokeOp) parts.push(strokeOp);

  return joinStyle(parts);
}

function labelStyle(label: DiagramLabel | undefined): string {
  if (label === undefined) return "";
  const parts: string[] = [];
  if (label.fontSize !== undefined) parts.push(`fontSize=${label.fontSize}`);
  if (label.fontFamily !== undefined && label.fontFamily.length > 0) {
    parts.push(`fontFamily=${label.fontFamily}`);
  }
  if (label.color !== undefined) parts.push(`fontColor=${label.color}`);
  if (label.fontWeight !== undefined && label.fontWeight >= 600) {
    parts.push("fontStyle=1");
  }
  if (label.align !== undefined) parts.push(`align=${label.align}`);
  if (label.verticalAlign !== undefined) {
    parts.push(`verticalAlign=${mapVerticalAlign(label.verticalAlign)}`);
  }
  if (label.opacity !== undefined) {
    const op = opacityPart("textOpacity", label.opacity);
    if (op) parts.push(op);
  }
  return joinStyle(parts);
}

function mapVerticalAlign(align: string): string {
  switch (align) {
    case "above":
    case "top":
      return "top";
    case "bottom":
      return "bottom";
    default:
      return "middle";
  }
}

function isDashed(token: string): boolean {
  if (token === "solid" || token === "none" || token === "") return false;
  return true;
}

/** draw.io opacities are 0–100. */
function opacityPart(key: string, value: number): string {
  if (!Number.isFinite(value) || value >= 1) return "";
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return `${key}=${pct}`;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function normalizeRotation(degrees: number): number {
  const mod = ((degrees % 360) + 360) % 360;
  return mod === 0 ? 0 : mod;
}

/** Prefer payload content for code blocks; otherwise the node label text. */
export function nodeLabelText(node: SerializedNode): string {
  if (node.type === "code-block") {
    const content = node.payload?.content;
    if (typeof content === "string" && content.length > 0) return content;
  }
  return node.label?.text ?? "";
}
