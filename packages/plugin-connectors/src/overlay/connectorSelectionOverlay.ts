/**
 * Connector selection overlay — endpoint markers and waypoint handles.
 */

import {
  OVERLAY_HANDLE_FILL_VAR,
  OVERLAY_HANDLE_STROKE_VAR,
  OVERLAY_PORT_HIGHLIGHT_VAR,
  type ConnectorRecord,
  overlayColorAttr,
  readOverlayColor,
  resolveEndpointWorld,
  screenSizeToWorld,
  type SelectionOverlayContext,
  type SelectionOverlayRenderer,
} from "@drwr/core";

import { ENDPOINT_HANDLE_RADIUS } from "../tools/endpointGeometry";
import { WAYPOINT_HANDLE_RADIUS } from "../tools/waypointGeometry";

const SVG_NS = "http://www.w3.org/2000/svg";
const HANDLE_STROKE_WIDTH = 1.5;

function shouldShowWaypointHandles(ctx: SelectionOverlayContext): boolean {
  return ctx.selection.nodeIds.length === 0 && ctx.selection.connectorIds.length === 1;
}

function drawEndpointSvg(
  worldRoot: SVGGElement,
  position: { x: number; y: number },
  role: "source" | "target",
  zoom: number,
): void {
  const circle = worldRoot.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(position.x));
  circle.setAttribute("cy", String(position.y));
  circle.setAttribute("r", String(screenSizeToWorld(ENDPOINT_HANDLE_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_PORT_HIGHLIGHT_VAR));
  circle.setAttribute("data-connector-endpoint", role);
  worldRoot.appendChild(circle);
}

function drawWaypointHandleSvg(
  worldRoot: SVGGElement,
  position: { x: number; y: number },
  index: number,
  zoom: number,
): void {
  const circle = worldRoot.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(position.x));
  circle.setAttribute("cy", String(position.y));
  circle.setAttribute("r", String(screenSizeToWorld(WAYPOINT_HANDLE_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_HANDLE_FILL_VAR));
  circle.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  circle.setAttribute("stroke-width", String(screenSizeToWorld(HANDLE_STROKE_WIDTH, zoom)));
  circle.setAttribute("data-waypoint-handle", String(index));
  worldRoot.appendChild(circle);
}

function drawEndpointCanvas(
  ctx: CanvasRenderingContext2D,
  position: { x: number; y: number },
  zoom: number,
): void {
  ctx.beginPath();
  ctx.arc(position.x, position.y, screenSizeToWorld(ENDPOINT_HANDLE_RADIUS, zoom), 0, Math.PI * 2);
  ctx.fillStyle = readOverlayColor(OVERLAY_PORT_HIGHLIGHT_VAR);
  ctx.fill();
}

function drawWaypointHandleCanvas(
  ctx: CanvasRenderingContext2D,
  position: { x: number; y: number },
  zoom: number,
): void {
  const radius = screenSizeToWorld(WAYPOINT_HANDLE_RADIUS, zoom);
  ctx.beginPath();
  ctx.arc(position.x, position.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = readOverlayColor(OVERLAY_HANDLE_FILL_VAR);
  ctx.fill();
  ctx.strokeStyle = readOverlayColor(OVERLAY_HANDLE_STROKE_VAR);
  ctx.lineWidth = screenSizeToWorld(HANDLE_STROKE_WIDTH, zoom);
  ctx.stroke();
}

function connectorShowsWaypointHandles(connector: ConnectorRecord): boolean {
  if (connector.routing === "bezier" || connector.routing === "orthogonal") {
    return true;
  }
  return connector.waypoints.length > 0;
}

function renderConnectorSvg(
  worldRoot: SVGGElement,
  connector: ConnectorRecord,
  ctx: SelectionOverlayContext,
  showWaypoints: boolean,
): void {
  const sourcePos = resolveEndpointWorld(ctx.document, ctx.nodeRegistry, connector.source);
  const targetPos = resolveEndpointWorld(ctx.document, ctx.nodeRegistry, connector.target);
  if (sourcePos === null || targetPos === null) return;

  const zoom = ctx.document.viewport.zoom;

  drawEndpointSvg(worldRoot, sourcePos, "source", zoom);
  drawEndpointSvg(worldRoot, targetPos, "target", zoom);

  if (showWaypoints && connectorShowsWaypointHandles(connector)) {
    for (let i = 0; i < connector.waypoints.length; i++) {
      drawWaypointHandleSvg(worldRoot, connector.waypoints[i]!, i, zoom);
    }
  }
}

function renderConnectorCanvas2d(
  canvasCtx: CanvasRenderingContext2D,
  connector: ConnectorRecord,
  ctx: SelectionOverlayContext,
  showWaypoints: boolean,
): void {
  const sourcePos = resolveEndpointWorld(ctx.document, ctx.nodeRegistry, connector.source);
  const targetPos = resolveEndpointWorld(ctx.document, ctx.nodeRegistry, connector.target);
  if (sourcePos === null || targetPos === null) return;

  const zoom = ctx.document.viewport.zoom;

  drawEndpointCanvas(canvasCtx, sourcePos, zoom);
  drawEndpointCanvas(canvasCtx, targetPos, zoom);

  if (showWaypoints && connectorShowsWaypointHandles(connector)) {
    for (const waypoint of connector.waypoints) {
      drawWaypointHandleCanvas(canvasCtx, waypoint, zoom);
    }
  }
}

export function createConnectorSelectionOverlayRenderer(): SelectionOverlayRenderer {
  return {
    renderSvg(worldRoot, ctx: SelectionOverlayContext): void {
      const showWaypoints = shouldShowWaypointHandles(ctx);
      for (const connectorId of ctx.selection.connectorIds) {
        const connector = ctx.document.connectors.find((candidate) => candidate.id === connectorId);
        if (connector === undefined) continue;
        renderConnectorSvg(worldRoot, connector, ctx, showWaypoints);
      }
    },

    renderCanvas2d(canvasCtx: CanvasRenderingContext2D, ctx: SelectionOverlayContext): void {
      const showWaypoints = shouldShowWaypointHandles(ctx);
      for (const connectorId of ctx.selection.connectorIds) {
        const connector = ctx.document.connectors.find((candidate) => candidate.id === connectorId);
        if (connector === undefined) continue;
        renderConnectorCanvas2d(canvasCtx, connector, ctx, showWaypoints);
      }
    },
  };
}
