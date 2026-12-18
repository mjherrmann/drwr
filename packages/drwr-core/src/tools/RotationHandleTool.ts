/**
 * RotationHandleTool — drag the rotation affordance for continuous preview rotation.
 */

import { ROTATION_STEP_DEG, SELECT_TOOL_ID } from "../config";
import { SetNodeRotationCommand } from "../commands/rotation/rotationCommands";
import {
  buildGroupRotateStartSnapshot,
  computeGroupRotatePreviewWithDelta,
  normalizeAngle,
  rectCenter,
  snapAngleToStep,
  type GroupRotateStartSnapshot,
} from "../geometry";
import { createRotateNodesCommand } from "../history";
import type { CanvasTool, ToolContext } from "../plugins/types";
import { selectionTouchesLockedContent } from "../selection/lockGates";
import { computeGroupBounds } from "../selection/selectionUtils";
import type { NodeId, Point } from "../types";
import {
  groupRotationHandlePosition,
  hitGroupRotationHandle,
} from "../overlay/groupSelectionGeometry";
import {
  hitRotationHandle,
  pointerAngleDeg,
  rotationHandlePosition,
} from "./rotationHandleGeometry";
import { getSelectedNodes, getSingleSelectedNode, getViewportZoom } from "./toolUtils";

export const ROTATION_HANDLE_TOOL_ID = "rotation-handle";

interface SingleDragState {
  readonly mode: "single";
  readonly nodeId: NodeId;
  readonly pointerId: number;
  readonly startRotation: number;
  readonly startAngle: number;
  readonly center: Point;
}

interface GroupDragState {
  readonly mode: "group";
  readonly primaryId: NodeId;
  readonly pointerId: number;
  readonly snapshot: GroupRotateStartSnapshot;
}

type DragState = SingleDragState | GroupDragState;

/** Signed shortest delta in degrees from `fromDeg` to `toDeg`. */
function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let delta = toDeg - fromDeg;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

export function createRotationHandleTool(): CanvasTool {
  let drag: DragState | null = null;

  return {
    id: ROTATION_HANDLE_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const doc = ctx.engine.documentStore.getDocument();
      if (selectionTouchesLockedContent(ctx.engine.getSelection(), doc)) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const zoom = getViewportZoom(ctx);
      const selectedNodes = getSelectedNodes(ctx);
      const registry = ctx.engine.pluginHost.nodeRegistry;
      if (
        selectedNodes.some(
          (node) => registry.get(node.type)?.supportsRotation === false,
        )
      ) {
        return;
      }

      if (selectedNodes.length >= 2) {
        const groupBounds = computeGroupBounds(selectedNodes, zoom);
        if (!hitGroupRotationHandle(world, groupBounds, zoom)) return;

        drag = {
          mode: "group",
          primaryId: selectedNodes[0]!.id,
          pointerId: event.pointerId,
          snapshot: buildGroupRotateStartSnapshot(groupBounds, selectedNodes, world),
        };
        ctx.engine.beginGesture("rotateNodes", drag.primaryId);
        event.preventDefault();
        return;
      }

      const node = getSingleSelectedNode(ctx);
      if (node === null) return;

      if (!hitRotationHandle(world, node, zoom, ctx.engine.getEffectiveGridUnit())) return;

      const center = rectCenter(node.bounds);
      drag = {
        mode: "single",
        nodeId: node.id,
        pointerId: event.pointerId,
        startRotation: node.rotation,
        startAngle: pointerAngleDeg(world, center),
        center,
      };
      ctx.engine.beginGesture("rotateNode", node.id);
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const grid = ctx.engine.documentStore.getDocument().grid;

      if (activeDrag.mode === "group") {
        const currentAngle = Math.atan2(
          world.y - activeDrag.snapshot.pivotWorld.y,
          world.x - activeDrag.snapshot.pivotWorld.x,
        );
        let deltaDeg = ((currentAngle - activeDrag.snapshot.startAngle) * 180) / Math.PI;
        if (grid.snapEnabled) {
          const lead = activeDrag.snapshot.nodeSnapshots[0]!;
          const rawRotation = normalizeAngle(lead.rotation + deltaDeg);
          const snappedRotation = snapAngleToStep(rawRotation, ROTATION_STEP_DEG);
          deltaDeg = shortestAngleDelta(lead.rotation, snappedRotation);
        }
        const preview = computeGroupRotatePreviewWithDelta(activeDrag.snapshot, deltaDeg);

        ctx.engine.gestureSession.preview((store) => {
          store.updateNodes(
            activeDrag.snapshot.nodeSnapshots.flatMap((snap) => {
              const pose = preview.get(snap.nodeId);
              if (pose === undefined) return [];
              return [
                {
                  id: snap.nodeId,
                  patch: {
                    rotation: pose.rotation,
                    bounds: {
                      ...snap.bounds,
                      x: pose.boundsX,
                      y: pose.boundsY,
                    },
                  },
                },
              ];
            }),
          );
        });
        return;
      }

      const currentAngle = pointerAngleDeg(world, activeDrag.center);
      const rawRotation = normalizeAngle(
        activeDrag.startRotation + shortestAngleDelta(activeDrag.startAngle, currentAngle),
      );
      const newRotation = grid.snapEnabled
        ? snapAngleToStep(rawRotation, ROTATION_STEP_DEG)
        : rawRotation;

      ctx.engine.gestureSession.preview((store) => {
        store.updateNode(activeDrag.nodeId, { rotation: newRotation });
      });
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      drag = null;

      if (!ctx.engine.gestureSession.isActive()) return;

      if (activeDrag.mode === "group") {
        const entries = activeDrag.snapshot.nodeSnapshots.map((snap) => {
          const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === snap.nodeId);
          return {
            nodeId: snap.nodeId,
            previousRotation: snap.rotation,
            nextRotation: node?.rotation ?? snap.rotation,
            previousBoundsX: snap.bounds.x,
            previousBoundsY: snap.bounds.y,
            nextBoundsX: node?.bounds.x ?? snap.bounds.x,
            nextBoundsY: node?.bounds.y ?? snap.bounds.y,
          };
        });
        const command = createRotateNodesCommand(entries);
        ctx.engine.commitGesture(command);
        return;
      }

      const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === activeDrag.nodeId);
      if (node === undefined) {
        ctx.engine.cancelGesture();
        return;
      }

      const command = new SetNodeRotationCommand(
        activeDrag.nodeId,
        activeDrag.startRotation,
        normalizeAngle(node.rotation),
      );
      ctx.engine.commitGesture(command);
    },
  };
}

/** Exported for overlay drawing and tests. */
export { rotationHandlePosition, groupRotationHandlePosition };
