/**
 * WaypointTool — edit connector waypoints: drag existing handles and path-drag
 * insert on the connector line.
 *
 * Registered as `waypoint-edit`; it augments the platform `select` tool while a
 * single connector is selected. Dragging a handle runs inside a `moveWaypoint`
 * Gesture_Session so the whole drag coalesces into one history entry.
 * **Path_Drag_Insert** adds a knot when the user drags from the path past
 * PATH_DRAG_INSERT_THRESHOLD. Once past the threshold, a gesture preview inserts
 * the knot under the pointer and routes the connector through it until release.
 * When document snap is enabled, add/move positions use snapPoint against the
 * effective grid unit. Orthogonal connectors store free (snapped) via-points;
 * axis alignment comes from expandOrthogonal at route time.
 */

import {
  AddWaypointCommand,
  MoveWaypointCommand,
  SELECT_TOOL_ID,
  createAddWaypointCommand,
  createRemoveWaypointCommand,
  pointsEqual,
  screenSizeToWorld,
  snapPoint,
  type CanvasTool,
  type ConnectorId,
  type ConnectorRecord,
  type Point,
  type ToolContext,
} from "@drwr/core";

import { endpointHitScreenRadius, findConnectorEndpointHit } from "./endpointGeometry";
import { nearestConnectorPathInsertion } from "./pathInsertion";
import { getViewportZoom } from "./toolUtils";
import {
  PATH_DRAG_INSERT_THRESHOLD,
  findNearestWaypoint,
  screenDragDistance,
  waypointHitScreenRadius,
  WAYPOINT_INSERT_TOLERANCE,
} from "./waypointGeometry";

export const WAYPOINT_TOOL_ID = "waypoint-edit";

interface DragState {
  readonly connectorId: ConnectorId;
  readonly index: number;
  readonly pointerId: number;
  readonly startPoint: Point;
  moved: boolean;
}

interface PathDragInsertState {
  readonly connectorId: ConnectorId;
  readonly pointerId: number;
  readonly startScreen: Point;
  /** Segment index from pointer down (`knots[i]` → `knots[i + 1]`). */
  readonly segmentIndex: number;
  readonly priorWaypointCount: number;
  started: boolean;
}

/** screenToWorld → optional grid snap (connector-line-editing Requirement 2). */
function snapWaypointPoint(ctx: ToolContext, world: Point): Point {
  const { snapEnabled } = ctx.engine.documentStore.getDocument().grid;
  if (!snapEnabled) return world;
  return snapPoint(world, ctx.engine.getEffectiveGridUnit());
}

function insertWaypointAt(
  waypoints: readonly Point[],
  index: number,
  point: Point,
): readonly Point[] {
  return [...waypoints.slice(0, index), point, ...waypoints.slice(index)];
}

function replaceWaypointAt(
  waypoints: readonly Point[],
  index: number,
  point: Point,
): readonly Point[] {
  return waypoints.map((existing, i) => (i === index ? point : existing));
}

/**
 * Connector under edit: the sole selected connector, or a connector hit on the
 * path when auxiliary tools run before `select` selects on pointer down.
 */
function getConnectorForPathEdit(ctx: ToolContext, world: Point): ConnectorRecord | null {
  if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return null;

  const selection = ctx.engine.getSelection();
  if (selection.nodeIds.length > 0 || selection.connectorIds.length > 1) return null;

  if (selection.connectorIds.length === 1) {
    const id = selection.connectorIds[0]!;
    return ctx.engine.documentStore.getDocument().connectors.find((c) => c.id === id) ?? null;
  }

  const hit = ctx.hitTest(world);
  if (hit?.kind === "connector") {
    return (
      ctx.engine.documentStore.getDocument().connectors.find((c) => c.id === hit.connectorId) ??
      null
    );
  }
  return null;
}

export function createWaypointTool(): CanvasTool {
  let drag: DragState | null = null;
  let pathDrag: PathDragInsertState | null = null;

  return {
    id: WAYPOINT_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const connector = getConnectorForPathEdit(ctx, world);
      if (connector === null) return;

      const zoom = getViewportZoom(ctx);
      const endpointRadius = screenSizeToWorld(endpointHitScreenRadius(), zoom);
      const waypointRadius = screenSizeToWorld(waypointHitScreenRadius(), zoom);

      if (findConnectorEndpointHit(ctx, connector, world, endpointRadius) !== null) return;

      const waypointHit = findNearestWaypoint(connector.waypoints, world, waypointRadius);
      if (waypointHit !== null) {
        drag = {
          connectorId: connector.id,
          index: waypointHit.index,
          pointerId: event.pointerId,
          startPoint: waypointHit.point,
          moved: false,
        };
        ctx.engine.beginGesture("moveWaypoint", connector.id, waypointHit.index);
        event.preventDefault();
        return;
      }

      const insertion = nearestConnectorPathInsertion(
        ctx,
        connector,
        world,
        screenSizeToWorld(WAYPOINT_INSERT_TOLERANCE, zoom),
      );
      if (insertion === null) return;

      pathDrag = {
        connectorId: connector.id,
        pointerId: event.pointerId,
        startScreen: ctx.pointerScreenPoint(event),
        segmentIndex: insertion.index,
        priorWaypointCount: connector.waypoints.length,
        started: false,
      };
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag !== null && event.pointerId === drag.pointerId) {
        if (!ctx.engine.gestureSession.isActive()) return;

        const world = snapWaypointPoint(ctx, ctx.screenToWorld(ctx.pointerScreenPoint(event)));

        const activeDrag = drag;
        activeDrag.moved = true;
        ctx.engine.gestureSession.preview((store) => {
          const connector = store
            .getDocument()
            .connectors.find((c) => c.id === activeDrag.connectorId);
          if (connector === undefined) return;
          const waypoints = connector.waypoints.map((wp, i) =>
            i === activeDrag.index ? world : wp,
          );
          store.updateConnector(activeDrag.connectorId, { waypoints });
        });
        return;
      }

      if (pathDrag !== null && event.pointerId === pathDrag.pointerId) {
        const screen = ctx.pointerScreenPoint(event);
        if (screenDragDistance(pathDrag.startScreen, screen) < PATH_DRAG_INSERT_THRESHOLD) {
          return;
        }

        const activePathDrag = pathDrag;
        const connector = ctx.engine.documentStore
          .getDocument()
          .connectors.find((c) => c.id === activePathDrag.connectorId);
        if (connector === undefined) return;

        const point = snapWaypointPoint(ctx, ctx.screenToWorld(screen));

        if (!activePathDrag.started) {
          activePathDrag.started = true;
          ctx.engine.beginGesture(
            "addWaypoint",
            activePathDrag.connectorId,
            activePathDrag.segmentIndex,
          );
        }

        if (!ctx.engine.gestureSession.isActive()) return;

        ctx.engine.gestureSession.preview((store) => {
          const current = store
            .getDocument()
            .connectors.find((c) => c.id === activePathDrag.connectorId);
          if (current === undefined) return;
          const alreadyInserted = current.waypoints.length > activePathDrag.priorWaypointCount;
          const waypoints = alreadyInserted
            ? replaceWaypointAt(current.waypoints, activePathDrag.segmentIndex, point)
            : insertWaypointAt(current.waypoints, activePathDrag.segmentIndex, point);
          store.updateConnector(activePathDrag.connectorId, { waypoints });
        });
        return;
      }

      void event;
      void ctx;
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag !== null && event.pointerId === drag.pointerId) {
        const activeDrag = drag;
        drag = null;
        if (!ctx.engine.gestureSession.isActive()) return;

        const connector = ctx.engine.documentStore
          .getDocument()
          .connectors.find((c) => c.id === activeDrag.connectorId);
        const finalPoint = connector?.waypoints[activeDrag.index];

        if (
          !activeDrag.moved ||
          finalPoint === undefined ||
          pointsEqual(finalPoint, activeDrag.startPoint)
        ) {
          ctx.engine.cancelGesture();
          return;
        }

        ctx.engine.commitGesture(
          new MoveWaypointCommand(
            activeDrag.connectorId,
            activeDrag.index,
            activeDrag.startPoint,
            finalPoint,
          ),
        );
        return;
      }

      if (pathDrag === null || event.pointerId !== pathDrag.pointerId) return;

      const activePathDrag = pathDrag;
      pathDrag = null;

      if (activePathDrag.started) {
        if (!ctx.engine.gestureSession.isActive()) return;

        const connector = ctx.engine.documentStore
          .getDocument()
          .connectors.find((c) => c.id === activePathDrag.connectorId);
        const finalPoint = connector?.waypoints[activePathDrag.segmentIndex];
        if (finalPoint === undefined) {
          ctx.engine.cancelGesture();
          return;
        }

        ctx.engine.commitGesture(
          new AddWaypointCommand(
            activePathDrag.connectorId,
            activePathDrag.segmentIndex,
            finalPoint,
            activePathDrag.priorWaypointCount,
          ),
        );
        return;
      }

      const endScreen = ctx.pointerScreenPoint(event);
      if (
        screenDragDistance(activePathDrag.startScreen, endScreen) < PATH_DRAG_INSERT_THRESHOLD
      ) {
        return;
      }

      const connector = ctx.engine.documentStore
        .getDocument()
        .connectors.find((c) => c.id === activePathDrag.connectorId);
      if (connector === undefined) return;

      const point = snapWaypointPoint(ctx, ctx.screenToWorld(endScreen));

      ctx.engine.execute(
        createAddWaypointCommand(
          connector.id,
          activePathDrag.segmentIndex,
          point,
        ),
      );
    },

    onContextMenu(event: MouseEvent, ctx: ToolContext): boolean {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return false;

      const selection = ctx.engine.getSelection();
      if (selection.connectorIds.length !== 1 || selection.nodeIds.length > 0) return false;

      const connectorId = selection.connectorIds[0]!;
      const connector = ctx.engine.documentStore
        .getDocument()
        .connectors.find((c) => c.id === connectorId);
      if (connector === undefined || connector.waypoints.length === 0) return false;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const waypointHit = findNearestWaypoint(
        connector.waypoints,
        world,
        screenSizeToWorld(waypointHitScreenRadius(), getViewportZoom(ctx)),
      );
      if (waypointHit === null) return false;

      ctx.engine.execute(
        createRemoveWaypointCommand(ctx.engine.documentStore, connectorId, waypointHit.index),
      );
      return true;
    },
  };
}
