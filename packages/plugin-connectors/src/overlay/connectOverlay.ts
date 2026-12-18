/**
 * Connect overlay — hover port affordances and drag preview feedback.
 *
 * Idle with hover draws start-connection affordances on the hovered node:
 * all four cardinal ports as large partly transparent outward arrows, plus
 * remaining ports within Port_Visibility_Radius of the pointer as matching
 * dots. During a drag, a routed connector preview follows the pointer;
 * in-range line-of-sight target ports receive filled accent highlights; nearby
 * visible ports that are not excluded endpoints show little × marks. Receiving
 * shapes do not show idle start-connection hover affordances. All indicators
 * use Attachment_Point positions (shape outline). Arrow and magnet sizes are
 * screen-constant via zoom.
 */

import {
  DefaultConnectorRegistry,
  OVERLAY_PORT_HIGHLIGHT_VAR,
  OVERLAY_PORT_STROKE_VAR,
  asConnectorId,
  computeEffectiveGridUnit,
  endpointRefsEqual,
  isPortInLineOfSight,
  overlayColorAttr,
  portMagnetRadiusWorld,
  PORT_START_ARROW_INSET_PX,
  PORT_START_ARROW_LENGTH_PX,
  readOverlayColor,
  resolvePortRevealNodeId,
  screenSizeToWorld,
  startArrowPortIdsFromOffer,
  type ConnectOverlayContext,
  type ConnectOverlayRenderer,
  type ConnectPreviewState,
  type ConnectorRecord,
  type DiagramDocument,
  type EndpointRef,
  type LocalRenderContext,
  type NodeId,
  type NodeRegistry,
  type Point,
  type PortEndpointRef,
  resolvePortWorldFromRegistry,
  type RoutingContext,
} from "@drwr/core";

import { PORT_VISIBILITY_RADIUS } from "../config";
import { DEFAULT_CONNECTOR_TYPE_ID, defaultConnectorType } from "../connectorType";
import { connectorCanvas2dRenderer } from "../renderers/canvas2d";
import { connectorSvgRenderer } from "../renderers/svg";
import { computeConnectorPath } from "../routing";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Outward arrow head proportions (screen px) — shaft + head silhouette. */
const ARROW_HEAD_LENGTH = PORT_START_ARROW_LENGTH_PX / 2;
const ARROW_HEAD_HALF_WIDTH = 16;
const ARROW_SHAFT_HALF_WIDTH = 6;
const ARROW_OPACITY = 0.4;
/** Idle non-cardinal port marker radius (screen px). */
const IDLE_DOT_RADIUS = 4.5;
const X_ARM = 2;
const X_STROKE_WIDTH = 1;
const TARGET_HIGHLIGHT_RADIUS = 6;

const previewConnectorRegistry = new DefaultConnectorRegistry();
previewConnectorRegistry.register(defaultConnectorType);

interface PortWorld {
  readonly endpoint: PortEndpointRef;
  readonly position: Point;
  /** Outward unit tangent at the attachment point (for start arrows). */
  readonly tangent: Point;
  readonly nodeId: NodeId;
}

interface ArrowMetrics {
  readonly length: number;
  readonly headLength: number;
  readonly headHalfWidth: number;
  readonly shaftHalfWidth: number;
  readonly inset: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sameEndpoint(a: EndpointRef, b: EndpointRef): boolean {
  return endpointRefsEqual(a, b);
}

function isDragging(preview: ConnectPreviewState | null): preview is ConnectPreviewState {
  return preview !== null && preview.phase === "dragging";
}

function arrowMetrics(zoom: number): ArrowMetrics {
  return {
    length: screenSizeToWorld(PORT_START_ARROW_LENGTH_PX, zoom),
    headLength: screenSizeToWorld(ARROW_HEAD_LENGTH, zoom),
    headHalfWidth: screenSizeToWorld(ARROW_HEAD_HALF_WIDTH, zoom),
    shaftHalfWidth: screenSizeToWorld(ARROW_SHAFT_HALF_WIDTH, zoom),
    inset: screenSizeToWorld(PORT_START_ARROW_INSET_PX, zoom),
  };
}

function portsForNode(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  nodeId: NodeId,
): PortWorld[] {
  const node = doc.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return [];

  const effectiveGridUnit = computeEffectiveGridUnit(
    doc.grid.gridUnitPx,
    doc.viewport.zoom,
  );

  let ports;
  try {
    const typeDef = nodeRegistry.get(node.type);
    if (typeDef === undefined) return [];
    ports = typeDef.getPorts(node, { effectiveGridUnit });
  } catch {
    return [];
  }

  return ports.map((port) => {
    const resolved = resolvePortWorldFromRegistry(nodeRegistry, node, port.id);
    return {
      endpoint: { kind: "port" as const, nodeId: node.id, portId: port.id },
      position: resolved.position,
      tangent: resolved.tangent,
      nodeId: node.id,
    };
  });
}

/** Idle hover affordances: edge-midpoint (or cardinal) start-arrow ports. */
function cardinalPortsForNode(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  nodeId: NodeId,
): PortWorld[] {
  const ports = portsForNode(doc, nodeRegistry, nodeId);
  const arrowIds = startArrowPortIdsFromOffer(ports.map((p) => ({ id: p.endpoint.portId ?? "" })));
  return ports.filter(
    (port) =>
      port.endpoint.portId !== undefined && arrowIds.has(port.endpoint.portId),
  );
}

/** Idle hover dots: offer ports that are not start-arrow affordances. */
function nonCardinalPortsForNode(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  nodeId: NodeId,
): PortWorld[] {
  const ports = portsForNode(doc, nodeRegistry, nodeId);
  const arrowIds = startArrowPortIdsFromOffer(ports.map((p) => ({ id: p.endpoint.portId ?? "" })));
  return ports.filter(
    (port) =>
      port.endpoint.portId === undefined || !arrowIds.has(port.endpoint.portId),
  );
}

function collectPortWorldPositions(doc: DiagramDocument, nodeRegistry: NodeRegistry): PortWorld[] {
  const results: PortWorld[] = [];
  for (const node of doc.nodes) {
    results.push(...portsForNode(doc, nodeRegistry, node.id));
  }
  return results;
}

function isExcludedEndpoint(
  endpoint: EndpointRef,
  excluded: readonly EndpointRef[],
): boolean {
  return excluded.some((candidate) => sameEndpoint(candidate, endpoint));
}

function targetHighlights(
  preview: ConnectPreviewState,
  ports: readonly PortWorld[],
  magnetRadius: number,
): PortWorld[] {
  const highlights: PortWorld[] = [];
  for (const port of ports) {
    if (isExcludedEndpoint(port.endpoint, preview.excludeEndpoints)) continue;
    if (distance(port.position, preview.pointerWorld) > magnetRadius) continue;
    highlights.push(port);
  }
  const fallback = preview.nearestTarget;
  if (
    fallback !== null &&
    fallback.endpoint.kind === "port" &&
    !isExcludedEndpoint(fallback.endpoint, preview.excludeEndpoints) &&
    !highlights.some((h) => sameEndpoint(h.endpoint, fallback.endpoint))
  ) {
    const fromPorts = ports.find((p) => sameEndpoint(p.endpoint, fallback.endpoint));
    if (fromPorts !== undefined) {
      highlights.push(fromPorts);
    }
  }
  return highlights;
}

function proximityPorts(
  pointerWorld: Point,
  ports: readonly PortWorld[],
  excludeEndpoints: readonly EndpointRef[],
  radius: number,
  highlighted: readonly PortWorld[],
): PortWorld[] {
  const results: PortWorld[] = [];
  for (const port of ports) {
    if (isExcludedEndpoint(port.endpoint, excludeEndpoints)) continue;
    if (distance(port.position, pointerWorld) > radius) continue;
    if (highlighted.some((h) => sameEndpoint(h.endpoint, port.endpoint))) continue;
    results.push(port);
  }
  return results;
}

function previewConnectorRecord(preview: ConnectPreviewState): ConnectorRecord {
  const base = {
    id: asConnectorId("__connect_preview__"),
    type: DEFAULT_CONNECTOR_TYPE_ID,
    source: preview.connectorSource,
    target: preview.connectorTarget,
    routing: preview.routing,
    waypoints: preview.waypoints,
    zIndex: 0,
    style: preview.style,
  };
  return {
    ...base,
    ...(preview.arrowStart !== undefined ? { arrowStart: preview.arrowStart } : {}),
    ...(preview.arrowEnd !== undefined ? { arrowEnd: preview.arrowEnd } : {}),
  };
}

function previewRoutingContext(
  ctx: ConnectOverlayContext,
  preview: ConnectPreviewState,
): RoutingContext {
  return {
    connector: previewConnectorRecord(preview),
    document: ctx.document,
    sourcePoint: preview.previewSourcePoint,
    targetPoint: preview.previewTargetPoint,
    nodeRegistry: ctx.nodeRegistry,
  };
}

function previewRenderContext(ctx: ConnectOverlayContext): LocalRenderContext {
  return {
    document: ctx.document,
    nodeRegistry: ctx.nodeRegistry,
    connectorRegistry: previewConnectorRegistry,
    labelEditTarget: null,
  };
}

function strokeLineSvg(
  parent: SVGGElement,
  a: Point,
  b: Point,
  stroke: string,
  width: number,
): void {
  const line = parent.ownerDocument.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", String(a.x));
  line.setAttribute("y1", String(a.y));
  line.setAttribute("x2", String(b.x));
  line.setAttribute("y2", String(b.y));
  line.setAttribute("stroke", stroke);
  line.setAttribute("stroke-width", String(width));
  line.setAttribute("stroke-linecap", "round");
  parent.appendChild(line);
}

function unitTangent(tangent: Point): Point {
  const len = Math.hypot(tangent.x, tangent.y);
  if (len === 0) return { x: 0, y: -1 };
  return { x: tangent.x / len, y: tangent.y / len };
}

/** Classic arrow silhouette (shaft + head) pointing outward from a cardinal port. */
function startArrowPoints(position: Point, tangent: Point, zoom: number): readonly Point[] {
  const m = arrowMetrics(zoom);
  const u = unitTangent(tangent);
  const px = -u.y;
  const py = u.x;
  const origin = {
    x: position.x - u.x * m.inset,
    y: position.y - u.y * m.inset,
  };
  const at = (along: number, across: number): Point => ({
    x: origin.x + u.x * along + px * across,
    y: origin.y + u.y * along + py * across,
  });
  const shaftEnd = m.length - m.headLength;
  return [
    at(m.length, 0), // tip
    at(shaftEnd, m.headHalfWidth), // head left wing
    at(shaftEnd, m.shaftHalfWidth), // shaft left at head join
    at(0, m.shaftHalfWidth), // base left
    at(0, -m.shaftHalfWidth), // base right
    at(shaftEnd, -m.shaftHalfWidth), // shaft right at head join
    at(shaftEnd, -m.headHalfWidth), // head right wing
  ];
}

/** Idle start arrow at an edge-midpoint port (large, partly transparent). */
function drawIdleStartArrowSvg(worldRoot: SVGGElement, port: PortWorld, zoom: number): void {
  const doc = worldRoot.ownerDocument;
  const group = doc.createElementNS(SVG_NS, "g");
  group.setAttribute("data-connect-port", "true");
  group.setAttribute("data-connect-start-arrow", "true");
  group.setAttribute("data-port-x", String(port.position.x));
  group.setAttribute("data-port-y", String(port.position.y));

  const points = startArrowPoints(port.position, port.tangent, zoom);
  const polygon = doc.createElementNS(SVG_NS, "polygon");
  polygon.setAttribute("points", points.map((p) => `${p.x},${p.y}`).join(" "));
  polygon.setAttribute("fill", overlayColorAttr(OVERLAY_PORT_HIGHLIGHT_VAR));
  polygon.setAttribute("fill-opacity", String(ARROW_OPACITY));
  polygon.setAttribute("stroke", "none");
  group.appendChild(polygon);

  worldRoot.appendChild(group);
}

/** Idle perimeter dot for a non-cardinal port (same color/opacity as start arrows). */
function drawIdlePortDotSvg(worldRoot: SVGGElement, port: PortWorld, zoom: number): void {
  const doc = worldRoot.ownerDocument;
  const group = doc.createElementNS(SVG_NS, "g");
  group.setAttribute("data-connect-port", "true");
  group.setAttribute("data-connect-port-dot", "true");
  group.setAttribute("data-port-x", String(port.position.x));
  group.setAttribute("data-port-y", String(port.position.y));

  const circle = doc.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(port.position.x));
  circle.setAttribute("cy", String(port.position.y));
  circle.setAttribute("r", String(screenSizeToWorld(IDLE_DOT_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_PORT_HIGHLIGHT_VAR));
  circle.setAttribute("fill-opacity", String(ARROW_OPACITY));
  circle.setAttribute("stroke", "none");
  group.appendChild(circle);

  worldRoot.appendChild(group);
}

/** Proximity × mark on a target perimeter port during connector drag. */
function drawProximityXSvg(worldRoot: SVGGElement, position: Point, zoom: number): void {
  const doc = worldRoot.ownerDocument;
  const group = doc.createElementNS(SVG_NS, "g");
  group.setAttribute("data-connect-proximity-port", "true");
  group.setAttribute("data-x", String(position.x));
  group.setAttribute("data-y", String(position.y));

  const arm = screenSizeToWorld(X_ARM, zoom);
  const strokeWidth = screenSizeToWorld(X_STROKE_WIDTH, zoom);
  const stroke = overlayColorAttr(OVERLAY_PORT_STROKE_VAR);
  strokeLineSvg(
    group,
    { x: position.x - arm, y: position.y - arm },
    { x: position.x + arm, y: position.y + arm },
    stroke,
    strokeWidth,
  );
  strokeLineSvg(
    group,
    { x: position.x + arm, y: position.y - arm },
    { x: position.x - arm, y: position.y + arm },
    stroke,
    strokeWidth,
  );

  worldRoot.appendChild(group);
}

function drawIdleStartArrowCanvas(
  ctx: CanvasRenderingContext2D,
  port: PortWorld,
  zoom: number,
): void {
  const points = startArrowPoints(port.position, port.tangent, zoom);
  ctx.save();
  ctx.globalAlpha = ARROW_OPACITY;
  ctx.fillStyle = readOverlayColor(OVERLAY_PORT_HIGHLIGHT_VAR);
  ctx.beginPath();
  const first = points[0]!;
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawIdlePortDotCanvas(
  ctx: CanvasRenderingContext2D,
  port: PortWorld,
  zoom: number,
): void {
  ctx.save();
  ctx.globalAlpha = ARROW_OPACITY;
  ctx.fillStyle = readOverlayColor(OVERLAY_PORT_HIGHLIGHT_VAR);
  ctx.beginPath();
  ctx.arc(
    port.position.x,
    port.position.y,
    screenSizeToWorld(IDLE_DOT_RADIUS, zoom),
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();
}

function drawProximityXCanvas(
  ctx: CanvasRenderingContext2D,
  position: Point,
  zoom: number,
): void {
  const arm = screenSizeToWorld(X_ARM, zoom);
  ctx.strokeStyle = readOverlayColor(OVERLAY_PORT_STROKE_VAR);
  ctx.lineWidth = screenSizeToWorld(X_STROKE_WIDTH, zoom);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(position.x - arm, position.y - arm);
  ctx.lineTo(position.x + arm, position.y + arm);
  ctx.moveTo(position.x + arm, position.y - arm);
  ctx.lineTo(position.x - arm, position.y + arm);
  ctx.stroke();
}

function drawHighlightSvg(worldRoot: SVGGElement, position: Point, zoom: number): void {
  const circle = worldRoot.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(position.x));
  circle.setAttribute("cy", String(position.y));
  circle.setAttribute("r", String(screenSizeToWorld(TARGET_HIGHLIGHT_RADIUS, zoom)));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_PORT_HIGHLIGHT_VAR));
  circle.setAttribute("data-connect-highlight", "true");
  worldRoot.appendChild(circle);
}

function drawHighlightCanvas(
  ctx: CanvasRenderingContext2D,
  position: Point,
  zoom: number,
): void {
  ctx.beginPath();
  ctx.arc(
    position.x,
    position.y,
    screenSizeToWorld(TARGET_HIGHLIGHT_RADIUS, zoom),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = readOverlayColor(OVERLAY_PORT_HIGHLIGHT_VAR);
  ctx.fill();
}

function drawConnectorPreviewSvg(
  worldRoot: SVGGElement,
  ctx: ConnectOverlayContext,
  preview: ConnectPreviewState,
): void {
  const routing = previewRoutingContext(ctx, preview);
  const path = computeConnectorPath(routing);
  const group = worldRoot.ownerDocument.createElementNS(SVG_NS, "g");
  group.setAttribute("data-connect-connector-preview", "true");
  worldRoot.appendChild(group);
  connectorSvgRenderer.drawPath(group, routing.connector, path, previewRenderContext(ctx));
}

function drawConnectorPreviewCanvas(
  canvasCtx: CanvasRenderingContext2D,
  ctx: ConnectOverlayContext,
  preview: ConnectPreviewState,
): void {
  const routing = previewRoutingContext(ctx, preview);
  const path = computeConnectorPath(routing);
  canvasCtx.save();
  connectorCanvas2dRenderer.drawPath(canvasCtx, routing.connector, path, previewRenderContext(ctx));
  canvasCtx.restore();
}

function drawIdleAffordances(
  drawArrow: (port: PortWorld) => void,
  drawDot: (port: PortWorld) => void,
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  nodeId: NodeId,
): void {
  for (const port of cardinalPortsForNode(doc, nodeRegistry, nodeId)) {
    drawArrow(port);
  }
  for (const port of nonCardinalPortsForNode(doc, nodeRegistry, nodeId)) {
    drawDot(port);
  }
}

/**
 * Hover wins when present (and requires pointerWorld); otherwise single-node
 * selection reveals idle ports without hover (Touch_Port_Reveal).
 */
function resolveIdlePortRevealNodeId(ctx: ConnectOverlayContext): NodeId | null {
  if (ctx.hoveredNodeId !== null) {
    if (ctx.pointerWorld === null) return null;
    return ctx.hoveredNodeId;
  }
  return resolvePortRevealNodeId(null, ctx.selection);
}

function lineOfSightPorts(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  ports: readonly PortWorld[],
  pointerWorld: Point,
): PortWorld[] {
  return ports.filter((port) =>
    isPortInLineOfSight(doc, nodeRegistry, port.nodeId, port.position, pointerWorld),
  );
}

function renderDragAffordances(
  drawHighlight: (position: Point) => void,
  drawProximity: (position: Point) => void,
  ctx: ConnectOverlayContext,
  preview: ConnectPreviewState,
): void {
  const zoom = ctx.document.viewport.zoom;
  const magnetRadius = portMagnetRadiusWorld(zoom);
  const visibilityRadius = screenSizeToWorld(PORT_VISIBILITY_RADIUS, zoom);
  const ports = lineOfSightPorts(
    ctx.document,
    ctx.nodeRegistry,
    collectPortWorldPositions(ctx.document, ctx.nodeRegistry),
    preview.pointerWorld,
  );
  const highlights = targetHighlights(preview, ports, magnetRadius);
  for (const port of highlights) {
    drawHighlight(port.position);
  }
  for (const port of proximityPorts(
    preview.pointerWorld,
    ports,
    preview.excludeEndpoints,
    visibilityRadius,
    highlights,
  )) {
    drawProximity(port.position);
  }
}

export function createConnectOverlayRenderer(): ConnectOverlayRenderer {
  return {
    renderSvg(worldRoot, ctx: ConnectOverlayContext): void {
      const preview = ctx.preview;
      const zoom = ctx.document.viewport.zoom;

      if (!isDragging(preview)) {
        const revealId = resolveIdlePortRevealNodeId(ctx);
        if (revealId === null) return;
        drawIdleAffordances(
          (port) => drawIdleStartArrowSvg(worldRoot, port, zoom),
          (port) => drawIdlePortDotSvg(worldRoot, port, zoom),
          ctx.document,
          ctx.nodeRegistry,
          revealId,
        );
        return;
      }

      drawConnectorPreviewSvg(worldRoot, ctx, preview);
      renderDragAffordances(
        (position) => drawHighlightSvg(worldRoot, position, zoom),
        (position) => drawProximityXSvg(worldRoot, position, zoom),
        ctx,
        preview,
      );
    },

    renderCanvas2d(canvasCtx: CanvasRenderingContext2D, ctx: ConnectOverlayContext): void {
      const preview = ctx.preview;
      const zoom = ctx.document.viewport.zoom;

      if (!isDragging(preview)) {
        const revealId = resolveIdlePortRevealNodeId(ctx);
        if (revealId === null) return;
        drawIdleAffordances(
          (port) => drawIdleStartArrowCanvas(canvasCtx, port, zoom),
          (port) => drawIdlePortDotCanvas(canvasCtx, port, zoom),
          ctx.document,
          ctx.nodeRegistry,
          revealId,
        );
        return;
      }

      drawConnectorPreviewCanvas(canvasCtx, ctx, preview);
      renderDragAffordances(
        (position) => drawHighlightCanvas(canvasCtx, position, zoom),
        (position) => drawProximityXCanvas(canvasCtx, position, zoom),
        ctx,
        preview,
      );
    },
  };
}
