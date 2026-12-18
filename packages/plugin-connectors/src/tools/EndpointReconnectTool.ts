/**
 * EndpointReconnectTool — drag a selected connector's source or target endpoint
 * to another port on the same shape or a port on another shape (including the
 * opposite endpoint's shape at a different port). Shape-body drops resolve on
 * commit only (port claim during preview; top-layer body fallback on release).
 */

import {
  SELECT_TOOL_ID,
  SHAPE_HOVER_SLOP_PX,
  createUpdateConnectorEndpointCommand,
  findNearestPort,
  findTopmostNodeInHoverBand,
  freeEndpoint,
  isLeafInsideLockedUnit,
  portMagnetRadiusWorld,
  resolveDragConnectPreviewTarget,
  resolveDragConnectTarget,
  resolvePortWorldFromRegistry,
  screenSizeToWorld,
  snapPoint,
  type CanvasTool,
  type ConnectorId,
  type EndpointRef,
  type ExecutionCommand,
  type Point,
  type ToolContext,
} from "@drwr/core";

import { buildReconnectConnectPreview } from "./connectPreviewBuilder";
import {
  clearConnectPreviewState,
  getConnectPreviewState,
  setConnectPreviewState,
} from "./connectPreviewState";
import {
  endpointHitScreenRadius,
  endpointRefsEqual,
  findSelectedConnectorEndpointHit,
  type EndpointRole,
} from "./endpointGeometry";
import { getViewportZoom } from "./toolUtils";

export const ENDPOINT_RECONNECT_TOOL_ID = "endpoint-reconnect";

interface DragState {
  readonly pointerId: number;
  readonly connectorId: ConnectorId;
  readonly role: EndpointRole;
  readonly endpoint: EndpointRef;
  readonly sourcePosition: Point;
  readonly oppositeEndpoint: EndpointRef;
}

function attachmentPosition(ctx: ToolContext, endpoint: EndpointRef): Point {
  if (endpoint.kind === "free") {
    return { x: endpoint.position.x, y: endpoint.position.y };
  }
  const document = ctx.engine.documentStore.getDocument();
  const node = document.nodes.find((candidate) => candidate.id === endpoint.nodeId);
  if (node === undefined) {
    throw new Error(`EndpointReconnectTool failed: node '${endpoint.nodeId}' is not in the document`);
  }
  const portId = endpoint.portId;
  if (portId === undefined) {
    throw new Error(
      `EndpointReconnectTool failed: endpoint on node '${endpoint.nodeId}' has no portId`,
    );
  }
  const registry = ctx.engine.pluginHost.nodeRegistry;
  if (registry.get(node.type) === undefined) {
    throw new Error(`EndpointReconnectTool failed: node type '${node.type}' is not registered`);
  }
  return resolvePortWorldFromRegistry(registry, node, portId).position;
}

function isEligibleReconnectTarget(
  activeDrag: DragState,
  candidate: EndpointRef,
): boolean {
  return (
    !endpointRefsEqual(activeDrag.endpoint, candidate) &&
    !endpointRefsEqual(activeDrag.oppositeEndpoint, candidate)
  );
}

function freeAt(
  ctx: ToolContext,
  world: Point,
): { readonly endpoint: EndpointRef; readonly position: Point } {
  const doc = ctx.engine.documentStore.getDocument();
  const position = doc.grid.snapEnabled
    ? snapPoint(world, ctx.engine.getEffectiveGridUnit())
    : { x: world.x, y: world.y };
  return { endpoint: freeEndpoint(position), position };
}

/** Commit resolve: port claim, then shape-body fallback, else free. */
function resolveCommitAt(
  ctx: ToolContext,
  world: Point,
  connectionOrigin: Point,
  exclude: readonly EndpointRef[],
): { readonly endpoint: EndpointRef; readonly position: Point } {
  const doc = ctx.engine.documentStore.getDocument();
  const portHit = resolveDragConnectTarget(
    doc,
    ctx.engine.pluginHost.nodeRegistry,
    world,
    connectionOrigin,
    getViewportZoom(ctx),
    exclude,
    {
      spatialIndex: ctx.engine.getSpatialIndex(),
      nodeIndex: ctx.engine.getNodeIndex(),
    },
  );
  if (portHit !== null) {
    return { endpoint: portHit.endpoint, position: portHit.position };
  }
  return freeAt(ctx, world);
}

/**
 * Preview resolve: port claim snap only. Over a shape body the preview follows
 * the pointer (no body-fallback snap). Empty canvas uses free (grid) snap.
 */
function resolvePreviewAt(
  ctx: ToolContext,
  world: Point,
  exclude: readonly EndpointRef[],
): {
  readonly endpoint: EndpointRef | null;
  readonly position: Point;
  readonly nearestTarget: { readonly endpoint: EndpointRef; readonly position: Point } | null;
} {
  const doc = ctx.engine.documentStore.getDocument();
  const zoom = getViewportZoom(ctx);
  const claim = resolveDragConnectPreviewTarget(
    doc,
    ctx.engine.pluginHost.nodeRegistry,
    world,
    zoom,
    exclude,
    {
      spatialIndex: ctx.engine.getSpatialIndex(),
      nodeIndex: ctx.engine.getNodeIndex(),
    },
  );
  if (claim !== null) {
    return {
      endpoint: claim.endpoint,
      position: claim.position,
      nearestTarget: { endpoint: claim.endpoint, position: claim.position },
    };
  }

  const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, zoom);
  const overShape =
    findTopmostNodeInHoverBand(doc, ctx.engine.pluginHost.nodeRegistry, world, slop) !== null;
  if (overShape) {
    return { endpoint: null, position: world, nearestTarget: null };
  }

  const free = freeAt(ctx, world);
  return { endpoint: free.endpoint, position: free.position, nearestTarget: null };
}

function nearestTargetFor(
  activeDrag: DragState,
  candidate: EndpointRef | null,
  position: Point,
): { readonly endpoint: EndpointRef; readonly position: Point } | null {
  if (
    candidate !== null &&
    candidate.kind === "port" &&
    isEligibleReconnectTarget(activeDrag, candidate)
  ) {
    return { endpoint: candidate, position };
  }
  return null;
}

export function createEndpointReconnectTool(): CanvasTool {
  let drag: DragState | null = null;

  function finishInteraction(ctx: ToolContext, command: ExecutionCommand | null = null): void {
    drag = null;
    clearConnectPreviewState();
    ctx.engine.eventBus.emit("connectPreview:changed", { preview: null });
    if (ctx.engine.gestureSession.isActive() && ctx.engine.gestureSession.kind === "connect") {
      ctx.engine.commitGesture(command);
    } else if (command !== null) {
      ctx.engine.execute(command);
    }
  }

  function emitPreview(
    ctx: ToolContext,
    activeDrag: DragState,
    pointerWorld: Point,
    nearestTarget: { readonly endpoint: EndpointRef; readonly position: Point } | null,
  ): void {
    const connector = ctx.engine.documentStore
      .getDocument()
      .connectors.find((candidate) => candidate.id === activeDrag.connectorId);
    if (connector === undefined) return;

    const oppositePosition = attachmentPosition(ctx, activeDrag.oppositeEndpoint);

    const preview = buildReconnectConnectPreview({
      connector,
      connectorId: activeDrag.connectorId,
      role: activeDrag.role,
      draggedEndpoint: activeDrag.endpoint,
      draggedPosition: activeDrag.sourcePosition,
      oppositeEndpoint: activeDrag.oppositeEndpoint,
      oppositePosition,
      pointerWorld,
      nearestTarget,
    });
    setConnectPreviewState(preview);
    ctx.engine.eventBus.emit("connectPreview:changed", { preview: getConnectPreviewState() });
  }

  function previewResolved(
    ctx: ToolContext,
    activeDrag: DragState,
    world: Point,
  ): void {
    const resolved = resolvePreviewAt(ctx, world, [
      activeDrag.endpoint,
      activeDrag.oppositeEndpoint,
    ]);
    emitPreview(
      ctx,
      activeDrag,
      resolved.nearestTarget !== null ? world : resolved.position,
      nearestTargetFor(activeDrag, resolved.endpoint, resolved.position),
    );
  }

  return {
    id: ENDPOINT_RECONNECT_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const hit = findSelectedConnectorEndpointHit(
        ctx,
        world,
        screenSizeToWorld(endpointHitScreenRadius(), getViewportZoom(ctx)),
      );
      if (hit === null) return;

      const connector = ctx.engine.documentStore
        .getDocument()
        .connectors.find((candidate) => candidate.id === hit.connectorId);
      if (connector === undefined) return;

      const sourcePosition = attachmentPosition(ctx, hit.endpoint);
      drag = {
        pointerId: event.pointerId,
        connectorId: hit.connectorId,
        role: hit.role,
        endpoint: hit.endpoint,
        sourcePosition,
        oppositeEndpoint: hit.role === "source" ? connector.target : connector.source,
      };

      ctx.engine.beginGesture("connect", hit.connectorId);
      previewResolved(ctx, drag, world);
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;
      const pointerWorld = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      previewResolved(ctx, drag, pointerWorld);
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      const pointerWorld = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const doc = ctx.engine.documentStore.getDocument();
      const zoom = getViewportZoom(ctx);

      // Releasing on the opposite endpoint cancels (do not detach to free).
      const rawHit = findNearestPort(
        doc,
        ctx.engine.pluginHost.nodeRegistry,
        pointerWorld,
        portMagnetRadiusWorld(zoom),
        ctx.engine.getEffectiveGridUnit(),
        {
          spatialIndex: ctx.engine.getSpatialIndex(),
          nodeIndex: ctx.engine.getNodeIndex(),
        },
      );
      if (
        rawHit !== null &&
        endpointRefsEqual(rawHit.endpoint, activeDrag.oppositeEndpoint)
      ) {
        finishInteraction(ctx, null);
        return;
      }

      const origin = attachmentPosition(ctx, activeDrag.oppositeEndpoint);
      const resolved = resolveCommitAt(ctx, pointerWorld, origin, [
        activeDrag.endpoint,
        activeDrag.oppositeEndpoint,
      ]);

      let command: ExecutionCommand | null = null;
      const next = resolved.endpoint;
      if (!endpointRefsEqual(activeDrag.endpoint, next)) {
        if (
          next.kind === "free" ||
          (next.kind === "port" &&
            isEligibleReconnectTarget(activeDrag, next) &&
            !isLeafInsideLockedUnit(doc, { kind: "node", id: next.nodeId }))
        ) {
          command = createUpdateConnectorEndpointCommand(
            ctx.engine.documentStore,
            activeDrag.connectorId,
            activeDrag.role,
            next,
          );
        }
      }
      finishInteraction(ctx, command);
    },
  };
}
