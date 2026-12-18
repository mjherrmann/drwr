/**
 * LineTool — two-click free/port line creation (active tool `draw-line`).
 */

import {
  SELECT_TOOL_ID,
  createAddConnectorCommand,
  lineEndpointsEquivalent,
  nextDocumentZIndex,
  resolvePointerLineEndpoint,
  type CanvasTool,
  type ConnectorRecord,
  type EndpointRef,
  type Point,
  type ToolContext,
} from "@drwr/core";

import { resolveDefaultConnectorStyle } from "../config";
import { DEFAULT_CONNECTOR_TYPE_ID } from "../connectorType";
import { buildCreateConnectPreview } from "./connectPreviewBuilder";
import {
  clearConnectPreviewState,
  getConnectPreviewState,
  setConnectPreviewState,
} from "./connectPreviewState";
import { getViewportZoom } from "./toolUtils";

export const LINE_TOOL_ID = "draw-line";
export const LINE_PALETTE_TYPE_ID = "line";

const CLICK_TRAVEL_PX = 4;

type PendingStart = {
  readonly endpoint: EndpointRef;
  readonly position: Point;
};

export function createLineTool(): CanvasTool {
  let pending: PendingStart | null = null;
  let press:
    | { readonly pointerId: number; readonly screenX: number; readonly screenY: number }
    | null = null;
  let escapeHandler: ((event: KeyboardEvent) => void) | null = null;

  function clearPreview(ctx: ToolContext): void {
    clearConnectPreviewState();
    ctx.engine.eventBus.emit("connectPreview:changed", { preview: null });
  }

  function resolveAt(ctx: ToolContext, world: Point, exclude?: readonly EndpointRef[]) {
    const doc = ctx.engine.documentStore.getDocument();
    return resolvePointerLineEndpoint({
      document: doc,
      nodeRegistry: ctx.engine.pluginHost.nodeRegistry,
      world,
      zoom: getViewportZoom(ctx),
      snapEnabled: doc.grid.snapEnabled,
      effectiveGridUnit: ctx.engine.getEffectiveGridUnit(),
      spatialIndex: ctx.engine.getSpatialIndex(),
      nodeIndex: ctx.engine.getNodeIndex(),
      ...(exclude !== undefined ? { excludeEndpoints: exclude } : {}),
    });
  }

  function emitPreview(ctx: ToolContext, start: PendingStart, pointerWorld: Point): void {
    const resolved = resolveAt(ctx, pointerWorld, [start.endpoint]);
    const defaults = ctx.engine.getConnectorAuthoringDefaults();
    const style = {
      ...resolveDefaultConnectorStyle(),
      strokeWidth: resolveDefaultConnectorStyle().strokeWidth,
    };
    const preview = buildCreateConnectPreview({
      source: start.endpoint,
      sourcePosition: start.position,
      pointerWorld: resolved.position,
      nearestTarget:
        resolved.endpoint.kind === "port"
          ? { endpoint: resolved.endpoint, position: resolved.position }
          : null,
      defaults,
      strokeWidth: style.strokeWidth,
    });
    // Force preview target for free ends (builder uses nearest or pointer).
    setConnectPreviewState({
      ...preview,
      connectorTarget: resolved.endpoint,
      previewTargetPoint: resolved.position,
      nearestTarget:
        resolved.endpoint.kind === "port"
          ? { endpoint: resolved.endpoint, position: resolved.position }
          : null,
    });
    ctx.engine.eventBus.emit("connectPreview:changed", { preview: getConnectPreviewState() });
  }

  function cancelPending(ctx: ToolContext): void {
    pending = null;
    clearPreview(ctx);
  }

  function returnToSelect(ctx: ToolContext): void {
    cancelPending(ctx);
    ctx.engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);
  }

  function commitLine(ctx: ToolContext, source: PendingStart, target: EndpointRef): void {
    if (lineEndpointsEquivalent(source.endpoint, target)) {
      cancelPending(ctx);
      return;
    }
    const defaults = ctx.engine.getConnectorAuthoringDefaults();
    const doc = ctx.engine.documentStore.getDocument();
    const connector: ConnectorRecord = {
      id: ctx.engine.documentStore.createConnectorId(),
      type: DEFAULT_CONNECTOR_TYPE_ID,
      source: source.endpoint,
      target,
      routing: defaults.routing,
      waypoints: [],
      zIndex: nextDocumentZIndex(doc),
      style: resolveDefaultConnectorStyle(),
      arrowStart: defaults.arrowStart ?? "none",
      arrowEnd: defaults.arrowEnd,
    };
    ctx.engine.execute(createAddConnectorCommand(connector));
    returnToSelect(ctx);
  }

  return {
    id: LINE_TOOL_ID,

    activate(ctx: ToolContext): void {
      cancelPending(ctx);
      escapeHandler = (event: KeyboardEvent): void => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        returnToSelect(ctx);
      };
      window.addEventListener("keydown", escapeHandler);
    },

    deactivate(ctx: ToolContext): void {
      if (escapeHandler !== null) {
        window.removeEventListener("keydown", escapeHandler);
        escapeHandler = null;
      }
      cancelPending(ctx);
    },

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (event.button !== 0) return;
      const screen = ctx.pointerScreenPoint(event);
      press = { pointerId: event.pointerId, screenX: screen.x, screenY: screen.y };
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (pending === null) return;
      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      emitPreview(ctx, pending, world);
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (press === null || event.pointerId !== press.pointerId) return;
      const screen = ctx.pointerScreenPoint(event);
      const travel = Math.hypot(screen.x - press.screenX, screen.y - press.screenY);
      press = null;
      if (travel > CLICK_TRAVEL_PX) return;

      const world = ctx.screenToWorld(screen);
      if (pending === null) {
        const resolved = resolveAt(ctx, world);
        pending = { endpoint: resolved.endpoint, position: resolved.position };
        emitPreview(ctx, pending, world);
        return;
      }

      const resolved = resolveAt(ctx, world, [pending.endpoint]);
      commitLine(ctx, pending, resolved.endpoint);
    },
  };
}
