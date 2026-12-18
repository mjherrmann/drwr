import type { SerializedConnector } from "@drwr/core";

import { joinStyle } from "./xml";
import { portToConnectionPoint } from "./geometry";

/** Map a drwr connector to a draw.io edge style string (including exit/entry). */
export function buildEdgeStyle(connector: SerializedConnector): string {
  const routing = routingStyle(connector.routing);
  const stroke = [
    `strokeColor=${connector.style.stroke}`,
    `strokeWidth=${connector.style.strokeWidth}`,
  ];
  if (isDashed(connector.style.strokeDasharray)) {
    stroke.push("dashed=1");
  }
  const opacity = opacityPart(connector.style.opacity);
  if (opacity) stroke.push(opacity);

  const arrows = [
    `startArrow=${mapArrow(connector.arrowStart)}`,
    `endArrow=${mapArrow(connector.arrowEnd)}`,
  ];

  const exits = connectionHints(connector);

  const labelParts: string[] = [];
  const label = connector.label;
  if (label?.fontSize !== undefined) labelParts.push(`fontSize=${label.fontSize}`);
  if (label?.fontFamily) labelParts.push(`fontFamily=${label.fontFamily}`);
  if (label?.color) labelParts.push(`fontColor=${label.color}`);

  return joinStyle([
    "html=1",
    routing,
    ...stroke,
    ...arrows,
    ...exits,
    ...labelParts,
    "labelBackgroundColor=default",
  ]);
}

function routingStyle(routing: SerializedConnector["routing"]): string {
  switch (routing) {
    case "orthogonal":
      return "edgeStyle=orthogonalEdgeStyle;rounded=0";
    case "bezier":
      return "curved=1";
    case "straight":
    default:
      return "";
  }
}

function mapArrow(kind: SerializedConnector["arrowStart"]): string {
  switch (kind) {
    case "triangle":
      return "block";
    case "diamond":
      return "diamond";
    case "circle":
      return "oval";
    case "none":
    case undefined:
      return "none";
    default:
      return "none";
  }
}

function connectionHints(connector: SerializedConnector): string[] {
  const parts: string[] = [];
  if (connector.source.kind === "port") {
    const exit = portToConnectionPoint(connector.source.portId);
    if (exit !== undefined) {
      parts.push(`exitX=${exit.x}`, `exitY=${exit.y}`, "exitPerimeter=1");
    }
  }
  if (connector.target.kind === "port") {
    const entry = portToConnectionPoint(connector.target.portId);
    if (entry !== undefined) {
      parts.push(`entryX=${entry.x}`, `entryY=${entry.y}`, "entryPerimeter=1");
    }
  }
  return parts;
}

function isDashed(token: string): boolean {
  if (token === "solid" || token === "none" || token === "") return false;
  return true;
}

function opacityPart(value: number): string {
  if (!Number.isFinite(value) || value >= 1) return "";
  return `opacity=${Math.round(Math.min(1, Math.max(0, value)) * 100)}`;
}
