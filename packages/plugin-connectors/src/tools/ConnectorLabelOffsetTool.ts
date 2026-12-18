/**
 * ConnectorLabelOffsetTool — drag the connector label offset handle.
 */

import {
  SELECT_TOOL_ID,
  buildRoutingContext,
  createSetConnectorLabelOffsetCommand,
  pointsEqual,
  screenSizeToWorld,
  type CanvasTool,
  type ConnectorId,
  type ConnectorRecord,
  type Point,
  type ToolContext,
} from "@drwr/core";

import { defaultConnectorType } from "../connectorType";
import {
  CONNECTOR_LABEL_HANDLE_RADIUS,
  connectorLabelWorldPosition,
  hitConnectorLabelHandle,
  offsetsEqual,
} from "./connectorLabelGeometry";
import { getViewportZoom } from "./toolUtils";

export const CONNECTOR_LABEL_OFFSET_TOOL_ID = "connector-label-offset";

interface DragState {
  readonly connectorId: ConnectorId;
  readonly pointerId: number;
  readonly startOffset: Point;
  readonly startWorld: Point;
  moved: boolean;
}

function getSingleSelectedConnector(ctx: ToolContext): ConnectorRecord | null {
  if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return null;
  const selection = ctx.engine.getSelection();
  if (selection.connectorIds.length !== 1 || selection.nodeIds.length > 0) return null;
  const id = selection.connectorIds[0]!;
  return ctx.engine.documentStore.getDocument().connectors.find((c) => c.id === id) ?? null;
}

function connectorPathPoints(ctx: ToolContext, connector: ConnectorRecord): readonly Point[] | null {
  const routing = buildRoutingContext(
    ctx.engine.documentStore.getDocument(),
    ctx.engine.pluginHost.nodeRegistry,
    connector,
  );
  if (routing === null) return null;
  return defaultConnectorType.computePath(routing).points;
}

export function createConnectorLabelOffsetTool(): CanvasTool {
  let drag: DragState | null = null;
  let escapeListener: ((event: KeyboardEvent) => void) | null = null;

  const clearEscapeListener = (): void => {
    if (escapeListener !== null) {
      window.removeEventListener("keydown", escapeListener);
      escapeListener = null;
    }
  };

  const cancelDrag = (ctx: ToolContext): void => {
    if (drag === null) return;
    drag = null;
    clearEscapeListener();
    if (ctx.engine.gestureSession.isActive()) {
      ctx.engine.cancelGesture();
    }
  };

  return {
    id: CONNECTOR_LABEL_OFFSET_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const connector = getSingleSelectedConnector(ctx);
      if (connector === null) return;

      const pathPoints = connectorPathPoints(ctx, connector);
      if (pathPoints === null) return;

      const handle = connectorLabelWorldPosition(connector, pathPoints);
      if (handle === null) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const handleRadius = screenSizeToWorld(CONNECTOR_LABEL_HANDLE_RADIUS, getViewportZoom(ctx));
      if (!hitConnectorLabelHandle(world, handle, handleRadius)) return;

      const startOffset = connector.label?.offset ?? { x: 0, y: 0 };
      drag = {
        connectorId: connector.id,
        pointerId: event.pointerId,
        startOffset,
        startWorld: world,
        moved: false,
      };
      ctx.engine.beginGesture("moveWaypoint", connector.id);
      escapeListener = (keyEvent: KeyboardEvent): void => {
        if (keyEvent.key !== "Escape") return;
        keyEvent.preventDefault();
        cancelDrag(ctx);
      };
      window.addEventListener("keydown", escapeListener);
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;
      if (!ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const activeDrag = drag;
      const delta = {
        x: world.x - activeDrag.startWorld.x,
        y: world.y - activeDrag.startWorld.y,
      };
      const nextOffset = {
        x: activeDrag.startOffset.x + delta.x,
        y: activeDrag.startOffset.y + delta.y,
      };

      if (!offsetsEqual(nextOffset, activeDrag.startOffset)) {
        activeDrag.moved = true;
      }

      ctx.engine.gestureSession.preview((store) => {
        const connector = store
          .getDocument()
          .connectors.find((c) => c.id === activeDrag.connectorId);
        if (connector === undefined || (connector.label?.text ?? "").length === 0) return;
        store.updateConnector(activeDrag.connectorId, {
          label: { ...connector.label, text: connector.label!.text, offset: nextOffset },
        });
      });
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      drag = null;
      clearEscapeListener();

      if (!ctx.engine.gestureSession.isActive()) return;

      const connector = ctx.engine.documentStore
        .getDocument()
        .connectors.find((c) => c.id === activeDrag.connectorId);
      const finalOffset = connector?.label?.offset ?? activeDrag.startOffset;

      if (
        !activeDrag.moved ||
        pointsEqual(finalOffset, activeDrag.startOffset)
      ) {
        ctx.engine.cancelGesture();
        return;
      }

      const command = createSetConnectorLabelOffsetCommand(
        ctx.engine.documentStore,
        activeDrag.connectorId,
        finalOffset,
      );
      ctx.engine.commitGesture(command);
    },
  };
}
