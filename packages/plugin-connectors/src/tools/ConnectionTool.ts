/**
 * ConnectionTool — drag from a source port to a target port to create a connector.
 *
 * Runs as a select-mode auxiliary: pointer down on a port within the magnet
 * radius starts a drag; pointer up on a different Endpoint_Ref (including
 * another port on the same node, or a shape-body fallback port) commits a
 * connector using session authoring defaults.
 */

import {
  createAddConnectorCommand,
  effectiveDiagramDefaults,
  findNearestPortForConnect,
  getSingleSelectedNode,
  isLeafInsideLockedUnit,
  nextDocumentZIndex,
  SELECT_TOOL_ID,
  hitResizeHandle,
  hitRotationHandle,
  resolveDragConnectPreviewTarget,
  resolveDragConnectTarget,
  screenSizeToWorld,
  type CanvasTool,
  type ConnectorRecord,
  type EndpointRef,
  type ExecutionCommand,
  type Point,
  type PortEndpointRef,
  resolvePortWorldFromRegistry,
  type PortHit,
  type ToolContext,
} from "@drwr/core";

import { resolveDefaultConnectorStyle } from "../config";
import { DEFAULT_CONNECTOR_TYPE_ID } from "../connectorType";
import { buildCreateConnectPreview } from "./connectPreviewBuilder";
import { clearConnectPreviewState, getConnectPreviewState, setConnectPreviewState } from "./connectPreviewState";
import {
  endpointHitScreenRadius,
  endpointRefsEqual,
  findSelectedConnectorEndpointHit,
} from "./endpointGeometry";
import { getViewportZoom } from "./toolUtils";

export const CONNECTION_TOOL_ID = "connect";

interface DragState {
  readonly pointerId: number;
  readonly source: PortEndpointRef;
  /** World position of the source attachment point (shape-outline intersection). */
  readonly sourcePosition: Point;
}

export function createConnectionTool(): CanvasTool {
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

  function nearestClaimPort(ctx: ToolContext, world: Point): PortHit | null {
    return findNearestPortForConnect(
      ctx.engine.documentStore.getDocument(),
      ctx.engine.pluginHost.nodeRegistry,
      world,
      getViewportZoom(ctx),
    );
  }

  function resolvePreviewTarget(
    ctx: ToolContext,
    pointerWorld: Point,
    exclude: readonly EndpointRef[],
  ): PortHit | null {
    return resolveDragConnectPreviewTarget(
      ctx.engine.documentStore.getDocument(),
      ctx.engine.pluginHost.nodeRegistry,
      pointerWorld,
      getViewportZoom(ctx),
      exclude,
      {
        spatialIndex: ctx.engine.getSpatialIndex(),
        nodeIndex: ctx.engine.getNodeIndex(),
      },
    );
  }

  function resolveCommitTarget(
    ctx: ToolContext,
    pointerWorld: Point,
    connectionOrigin: Point,
    exclude: readonly EndpointRef[],
  ): PortHit | null {
    return resolveDragConnectTarget(
      ctx.engine.documentStore.getDocument(),
      ctx.engine.pluginHost.nodeRegistry,
      pointerWorld,
      connectionOrigin,
      getViewportZoom(ctx),
      exclude,
      {
        spatialIndex: ctx.engine.getSpatialIndex(),
        nodeIndex: ctx.engine.getNodeIndex(),
      },
    );
  }

  function attachmentPosition(ctx: ToolContext, endpoint: PortEndpointRef): Point {
    const document = ctx.engine.documentStore.getDocument();
    const node = document.nodes.find((candidate) => candidate.id === endpoint.nodeId);
    if (node === undefined) {
      throw new Error(
        `ConnectionTool failed: node '${endpoint.nodeId}' is not in the document`,
      );
    }
    const portId = endpoint.portId;
    if (portId === undefined) {
      throw new Error(
        `ConnectionTool failed: endpoint on node '${endpoint.nodeId}' has no portId`,
      );
    }
    const registry = ctx.engine.pluginHost.nodeRegistry;
    if (registry.get(node.type) === undefined) {
      throw new Error(
        `ConnectionTool failed: node type '${node.type}' is not registered`,
      );
    }
    return resolvePortWorldFromRegistry(registry, node, portId).position;
  }

  function emitPreview(
    ctx: ToolContext,
    activeDrag: DragState,
    pointerWorld: Point,
    nearestTarget: { readonly endpoint: EndpointRef; readonly position: Point } | null,
  ): void {
    const defaults = ctx.engine.getConnectorAuthoringDefaults();
    const strokeWidth = effectiveDiagramDefaults(ctx.engine.documentStore.getDocument()).strokeWidth;
    const preview = buildCreateConnectPreview({
      source: activeDrag.source,
      sourcePosition: activeDrag.sourcePosition,
      pointerWorld,
      nearestTarget,
      defaults,
      strokeWidth,
    });
    setConnectPreviewState(preview);
    ctx.engine.eventBus.emit("connectPreview:changed", { preview: getConnectPreviewState() });
  }

  return {
    id: CONNECTION_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      if (
        findSelectedConnectorEndpointHit(
          ctx,
          world,
          screenSizeToWorld(endpointHitScreenRadius(), getViewportZoom(ctx)),
        ) !== null
      ) {
        return;
      }

      // Transform chrome wins when it is at least as close as any port magnet.
      const selectedNode = getSingleSelectedNode(ctx);
      if (selectedNode !== null) {
        const zoom = getViewportZoom(ctx);
        const handle = hitResizeHandle(world, selectedNode, zoom);
        if (handle !== null) {
          const port = nearestClaimPort(ctx, world);
          const distToHandle = Math.hypot(world.x - handle.point.x, world.y - handle.point.y);
          if (port === null || distToHandle <= port.distance) {
            return;
          }
        }
        if (hitRotationHandle(world, selectedNode, zoom)) {
          return;
        }
      }

      const hit = nearestClaimPort(ctx, world);
      if (hit === null) return;
      const doc = ctx.engine.documentStore.getDocument();
      if (
        isLeafInsideLockedUnit(doc, { kind: "node", id: hit.endpoint.nodeId })
      ) {
        return;
      }
      const sourcePosition = attachmentPosition(ctx, hit.endpoint);
      drag = { pointerId: event.pointerId, source: hit.endpoint, sourcePosition };
      // Claim exclusive Gesture_Session so move/transform cannot also arm.
      ctx.engine.beginGesture("connect", hit.endpoint.nodeId);
      emitPreview(ctx, drag, hit.position, null);
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const pointerWorld = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const hit = resolvePreviewTarget(ctx, pointerWorld, [drag.source]);
      const nearestTarget =
        hit !== null ? { endpoint: hit.endpoint, position: hit.position } : null;

      emitPreview(ctx, drag, pointerWorld, nearestTarget);
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;
      const source = drag.source;
      const sourcePosition = drag.sourcePosition;

      const pointerWorld = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const hit = resolveCommitTarget(ctx, pointerWorld, sourcePosition, [source]);
      let command: ExecutionCommand | null = null;
      if (hit !== null && !endpointRefsEqual(source, hit.endpoint)) {
        const doc = ctx.engine.documentStore.getDocument();
        const targetLocked = isLeafInsideLockedUnit(doc, {
          kind: "node",
          id: hit.endpoint.nodeId,
        });
        const sourceLocked = isLeafInsideLockedUnit(doc, {
          kind: "node",
          id: source.nodeId,
        });
        if (!targetLocked && !sourceLocked) {
          const defaults = ctx.engine.getConnectorAuthoringDefaults();
          const store = ctx.engine.documentStore;
          const docDefaults = effectiveDiagramDefaults(store.getDocument());
          const connector: ConnectorRecord = {
            id: store.createConnectorId(),
            type: DEFAULT_CONNECTOR_TYPE_ID,
            source,
            target: hit.endpoint,
            routing: defaults.routing,
            waypoints: [],
            zIndex: nextDocumentZIndex(store.getDocument()),
            style: { ...resolveDefaultConnectorStyle(), stroke: docDefaults.stroke, strokeWidth: docDefaults.strokeWidth },
            arrowStart: defaults.arrowStart ?? "none",
            arrowEnd: defaults.arrowEnd,
          };
          command = createAddConnectorCommand(connector);
        }
      }

      finishInteraction(ctx, command);
    },
  };
}
