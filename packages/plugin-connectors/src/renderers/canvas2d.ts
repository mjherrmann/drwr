/**
 * Canvas 2D connector renderer.
 *
 * Bezier paths draw true `bezierCurveTo` segments when undecorated; polyline
 * paths (straight and orthogonal) draw `lineTo` through the routed vertices.
 * When a crossing decoration is present on the local render context, the stroke
 * uses jump/gap opcodes instead (arrows and labels still use undecorated geometry).
 */

import type { ConnectorCanvas2dRenderer, PathGeometry } from "@drwr/core";
import {
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontSize,
  isEditingConnectorLabel,
  labelAtPathMidpoint,
} from "@drwr/core";

import { applyDecoratedStrokeCanvas } from "../crossings/batchDraw";
import type { ConnectorPathGeometry } from "../routing/pathGeometry";
import { connectorArrowShapes } from "./decorations";
import {
  applyCanvasConnectorStyle,
  drawCanvasArrowHead,
  drawCanvasConnectorLabel,
} from "./renderUtils";

function asConnectorGeometry(path: PathGeometry): ConnectorPathGeometry {
  return path as ConnectorPathGeometry;
}

function strokeUndecoratedPath(
  ctx: CanvasRenderingContext2D,
  geometry: ConnectorPathGeometry,
): void {
  if (geometry.kind === "bezier" && geometry.segments !== undefined) {
    const segments = geometry.segments;
    if (segments.length === 0) return;
    const start = segments[0]!.p0;
    ctx.moveTo(start.x, start.y);
    for (const seg of segments) {
      ctx.bezierCurveTo(seg.c1.x, seg.c1.y, seg.c2.x, seg.c2.y, seg.p1.x, seg.p1.y);
    }
    return;
  }
  const points = geometry.points;
  if (points.length === 0) return;
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i]!.x, points[i]!.y);
  }
}

export const connectorCanvas2dRenderer: ConnectorCanvas2dRenderer = {
  drawPath(ctx, connector, path, local): void {
    const fallback = effectiveDiagramDefaults(local.document);
    const strokeWidth = connector.style.strokeWidth;
    const labelFontSize = effectiveLabelFontSize(connector.label, fallback.labelFontSize);
    const labelColor = effectiveLabelColor(connector.label, fallback.labelColor);
    const geometry = asConnectorGeometry(path);
    const decorated = local.connectorDecoratedStroke;
    applyCanvasConnectorStyle(ctx, connector, strokeWidth);
    ctx.beginPath();

    if (decorated !== undefined && decorated !== null && decorated.opcodes.length > 0) {
      applyDecoratedStrokeCanvas(ctx, decorated.opcodes);
    } else {
      strokeUndecoratedPath(ctx, geometry);
    }
    ctx.stroke();

    const arrows = connectorArrowShapes(connector, path, strokeWidth);
    if (arrows.start !== undefined) {
      drawCanvasArrowHead(ctx, arrows.start, connector.style.stroke, strokeWidth);
    }
    if (arrows.end !== undefined) {
      drawCanvasArrowHead(ctx, arrows.end, connector.style.stroke, strokeWidth);
    }

    if (connector.label !== undefined && !isEditingConnectorLabel(local.labelEditTarget, connector.id)) {
      const midpoint = labelAtPathMidpoint(path.points);
      if (midpoint !== null) {
        drawCanvasConnectorLabel(
          ctx,
          connector.id,
          connector.label,
          midpoint,
          labelFontSize,
          labelColor,
        );
      }
    }
  },
};
