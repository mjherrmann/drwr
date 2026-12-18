/**
 * Selection overlay — connector label offset drag handle.
 */

import {
  OVERLAY_HANDLE_FILL_VAR,
  OVERLAY_HANDLE_STROKE_VAR,
  buildRoutingContext,
  overlayColorAttr,
  readOverlayColor,
  screenSizeToWorld,
  type SelectionOverlayContext,
  type SelectionOverlayRenderer,
} from "@drwr/core";

import { defaultConnectorType } from "../connectorType";
import {
  CONNECTOR_LABEL_HANDLE_RADIUS,
  connectorLabelWorldPosition,
} from "../tools/connectorLabelGeometry";

const SVG_NS = "http://www.w3.org/2000/svg";

const HANDLE_STROKE_WIDTH = 1.5;

function drawHandleSvg(parent: SVGGElement, point: { x: number; y: number }, zoom: number): void {
  const circle = parent.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(point.x));
  circle.setAttribute("cy", String(point.y));
  circle.setAttribute("r", String(screenSizeToWorld(CONNECTOR_LABEL_HANDLE_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_HANDLE_FILL_VAR));
  circle.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  circle.setAttribute("stroke-width", String(screenSizeToWorld(HANDLE_STROKE_WIDTH, zoom)));
  circle.setAttribute("data-connector-label-handle", "true");
  parent.appendChild(circle);
}

function drawHandleCanvas(
  ctx: CanvasRenderingContext2D,
  point: { x: number; y: number },
  zoom: number,
): void {
  const radius = screenSizeToWorld(CONNECTOR_LABEL_HANDLE_RADIUS, zoom);
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = readOverlayColor(OVERLAY_HANDLE_FILL_VAR);
  ctx.fill();
  ctx.strokeStyle = readOverlayColor(OVERLAY_HANDLE_STROKE_VAR);
  ctx.lineWidth = screenSizeToWorld(HANDLE_STROKE_WIDTH, zoom);
  ctx.stroke();
}

export function createConnectorLabelOverlayRenderer(): SelectionOverlayRenderer {
  return {
    renderSvg(worldRoot, ctx: SelectionOverlayContext): void {
      if (ctx.selection.connectorIds.length !== 1 || ctx.selection.nodeIds.length > 0) return;

      const connectorId = ctx.selection.connectorIds[0]!;
      const connector = ctx.document.connectors.find((c) => c.id === connectorId);
      if (connector === undefined) return;

      const routing = buildRoutingContext(ctx.document, ctx.nodeRegistry, connector);
      if (routing === null) return;

      const path = defaultConnectorType.computePath(routing);
      const handle = connectorLabelWorldPosition(connector, path.points);
      if (handle === null) return;

      drawHandleSvg(worldRoot, handle, ctx.document.viewport.zoom);
    },

    renderCanvas2d(canvasCtx: CanvasRenderingContext2D, ctx: SelectionOverlayContext): void {
      if (ctx.selection.connectorIds.length !== 1 || ctx.selection.nodeIds.length > 0) return;

      const connectorId = ctx.selection.connectorIds[0]!;
      const connector = ctx.document.connectors.find((c) => c.id === connectorId);
      if (connector === undefined) return;

      const routing = buildRoutingContext(ctx.document, ctx.nodeRegistry, connector);
      if (routing === null) return;

      const path = defaultConnectorType.computePath(routing);
      const handle = connectorLabelWorldPosition(connector, path.points);
      if (handle === null) return;

      drawHandleCanvas(canvasCtx, handle, ctx.document.viewport.zoom);
    },
  };
}
