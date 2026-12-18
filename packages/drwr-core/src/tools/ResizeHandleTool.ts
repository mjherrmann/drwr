/**
 * ResizeHandleTool — axis-aware scale via eight transformed bounding-box handles.
 */

import { SELECT_TOOL_ID, SNAP_THRESHOLD_SCREEN_PX, TOUCH_HIT_MIN_RADIUS_PX } from "../config";
import { ResizeNodeCommand } from "../commands/scale/resizeCommands";
import {
  buildGroupResizeStartSnapshot,
  buildResizeStartSnapshot,
  computeGroupResizePreview,
  computeNodeAlignmentSnap,
  computeResizePreview,
  mapLocalToWorld,
  peerOnlyGuides,
  resizeFreeEdgesFromHandleAnchor,
  screenSizeToWorld,
  unionTransformOverlayAabb,
  type GroupResizeStartSnapshot,
  type ResizeStartSnapshot,
} from "../geometry";
import { createResizeNodesCommand } from "../history";
import type { CanvasTool, ToolContext } from "../plugins/types";
import { computeTransformOverlayRect } from "../render";
import { selectionTouchesLockedContent } from "../selection/lockGates";
import { computeGroupBounds } from "../selection/selectionUtils";
import type { NodeId, NodeRecord, Point } from "../types";
import {
  groupResizeHandlePositions,
  hitGroupResizeHandle,
} from "../overlay/groupSelectionGeometry";
import { hitResizeHandle, RESIZE_HANDLE_SIZE } from "./resizeHandleGeometry";
import { getSelectedNodes, getSingleSelectedNode, getViewportZoom } from "./toolUtils";
import { findNearestPortForConnect } from "../viewport/portHitTest";

export const RESIZE_HANDLE_TOOL_ID = "resize-handle";

interface SingleDragState {
  readonly mode: "single";
  readonly nodeId: NodeId;
  readonly pointerId: number;
  readonly snapshot: ResizeStartSnapshot;
  /** Offset from handle world pos to initial cursor pos (cursor - handle). */
  readonly cursorOffset: Point;
}

interface GroupDragState {
  readonly mode: "group";
  readonly primaryId: NodeId;
  readonly pointerId: number;
  readonly snapshot: GroupResizeStartSnapshot;
  /** Offset from handle world pos to initial cursor pos (cursor - handle). */
  readonly cursorOffset: Point;
}

type DragState = SingleDragState | GroupDragState;

function thresholdWorldFromZoom(zoom: number): number {
  return zoom > 0 ? SNAP_THRESHOLD_SCREEN_PX / zoom : SNAP_THRESHOLD_SCREEN_PX;
}

export function createResizeHandleTool(): CanvasTool {
  let drag: DragState | null = null;

  return {
    id: RESIZE_HANDLE_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const doc = ctx.engine.documentStore.getDocument();
      if (selectionTouchesLockedContent(ctx.engine.getSelection(), doc)) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const zoom = getViewportZoom(ctx);
      const gridUnit = ctx.engine.getEffectiveGridUnit();
      const selectedNodes = getSelectedNodes(ctx);

      if (selectedNodes.length >= 2) {
        const groupBounds = computeGroupBounds(selectedNodes, zoom, gridUnit);
        const handle = hitGroupResizeHandle(world, groupBounds, zoom);
        if (handle === null) return;

        const snapshot = buildGroupResizeStartSnapshot(groupBounds, handle.id, selectedNodes);
        // For the group synthetic node (rotation=0, scale=1), handle world =
        // groupBounds origin + handleLocal.
        const handleWorld: Point = {
          x: groupBounds.x + snapshot.resizeSnapshot.handleLocal.x,
          y: groupBounds.y + snapshot.resizeSnapshot.handleLocal.y,
        };
        drag = {
          mode: "group",
          primaryId: selectedNodes[0]!.id,
          pointerId: event.pointerId,
          snapshot,
          cursorOffset: { x: world.x - handleWorld.x, y: world.y - handleWorld.y },
        };
        ctx.engine.beginGesture("resizeNodes", drag.primaryId);
        event.preventDefault();
        return;
      }

      const node = getSingleSelectedNode(ctx);
      if (node === null) return;

      const handle = hitResizeHandle(world, node, zoom, {}, gridUnit);
      if (handle === null) return;

      // Resize-handle disc always wins; defer to ports only off the handle chrome.
      const handleHitRadius = screenSizeToWorld(
        Math.max(RESIZE_HANDLE_SIZE, TOUCH_HIT_MIN_RADIUS_PX),
        zoom,
      );
      const onHandle =
        Math.hypot(world.x - handle.point.x, world.y - handle.point.y) <= handleHitRadius;
      if (!onHandle) {
        const port = findNearestPortForConnect(
          ctx.engine.documentStore.getDocument(),
          ctx.engine.pluginHost.nodeRegistry,
          world,
          zoom,
          {
            spatialIndex: ctx.engine.getSpatialIndex(),
            nodeIndex: ctx.engine.getNodeIndex(),
          },
        );
        if (
          port !== null &&
          port.distance <= Math.hypot(world.x - handle.point.x, world.y - handle.point.y)
        ) {
          return;
        }
      }

      const snapshot = buildResizeStartSnapshot(node, handle.id);
      // Compute the mathematical handle world position (unpadded) so the offset
      // is between cursor and where computeResizePreview expects the handle.
      const handleWorld = mapLocalToWorld(snapshot.handleLocal, node);
      drag = {
        mode: "single",
        nodeId: node.id,
        pointerId: event.pointerId,
        snapshot,
        cursorOffset: { x: world.x - handleWorld.x, y: world.y - handleWorld.y },
      };
      ctx.engine.beginGesture("resizeNode", node.id);
      event.preventDefault();
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const rawScreen = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      // Subtract the initial cursor-to-handle offset so the shape edge moves
      // relative to pointer movement rather than snapping to cursor position.
      const rawCursor: Point = {
        x: rawScreen.x - drag.cursorOffset.x,
        y: rawScreen.y - drag.cursorOffset.y,
      };
      const lockAspectRatio = event.shiftKey;
      const activeDrag = drag;
      const grid = ctx.engine.documentStore.getDocument().grid;
      const docNodes = ctx.engine.documentStore.getDocument().nodes;

      if (activeDrag.mode === "group") {
        let cursorWorld = rawCursor;
        if (grid.snapEnabled) {
          const unsnapped = computeGroupResizePreview(activeDrag.snapshot, rawCursor, {
            lockAspectRatio,
          });
          const previewNodes: NodeRecord[] = [];
          for (const snap of activeDrag.snapshot.nodeSnapshots) {
            const node = docNodes.find((n) => n.id === snap.nodeId);
            const pose = unsnapped.get(snap.nodeId);
            if (node === undefined || pose === undefined) continue;
            previewNodes.push({
              ...node,
              scaleX: pose.scaleX,
              scaleY: pose.scaleY,
              bounds: {
                ...snap.bounds,
                x: pose.boundsX,
                y: pose.boundsY,
              },
            });
          }
          if (previewNodes.length > 0) {
            const subjectAabb = unionTransformOverlayAabb(previewNodes);
            const result = computeNodeAlignmentSnap({
              subjectAabb,
              documentNodes: docNodes,
              excludeNodeIds: new Set(activeDrag.snapshot.nodeSnapshots.map((s) => s.nodeId)),
              gridUnit: ctx.engine.getEffectiveGridUnit(),
              thresholdWorld: thresholdWorldFromZoom(getViewportZoom(ctx)),
              resizeFreeEdges: resizeFreeEdgesFromHandleAnchor(
                activeDrag.snapshot.resizeSnapshot.handleLocal,
                activeDrag.snapshot.resizeSnapshot.anchorLocal,
              ),
              spatialIndex: ctx.engine.getSpatialIndex(),
              nodeIndex: ctx.engine.getNodeIndex(),
              viewportBounds: ctx.viewportBounds(),
            });
            // Absorb free-edge snap into the cursor (anchor stays fixed).
            cursorWorld = { x: rawCursor.x + result.dx, y: rawCursor.y + result.dy };
            ctx.engine.setSnapGuides(peerOnlyGuides(result.guides));
            ctx.engine.setDragPerimeter({
              x: subjectAabb.x + result.dx,
              y: subjectAabb.y + result.dy,
              width: subjectAabb.width,
              height: subjectAabb.height,
            });
          }
        } else {
          ctx.engine.setSnapGuides(null);
        }

        const preview = computeGroupResizePreview(activeDrag.snapshot, cursorWorld, {
          lockAspectRatio,
        });
        ctx.engine.gestureSession.preview((store) => {
          store.updateNodes(
            activeDrag.snapshot.nodeSnapshots.flatMap((snap) => {
              const pose = preview.get(snap.nodeId);
              if (pose === undefined) return [];
              return [
                {
                  id: snap.nodeId,
                  patch: {
                    scaleX: pose.scaleX,
                    scaleY: pose.scaleY,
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

      const node = docNodes.find((n) => n.id === activeDrag.nodeId);
      if (node === undefined) {
        drag = null;
        ctx.engine.setSnapGuides(null);
        ctx.engine.setDragPerimeter(null);
        ctx.engine.cancelGesture();
        return;
      }

      let cursorWorld = rawCursor;
      if (grid.snapEnabled) {
        const unsnapped = computeResizePreview(activeDrag.snapshot, rawCursor, { lockAspectRatio });
        const previewNode = {
          ...node,
          scaleX: unsnapped.scaleX,
          scaleY: unsnapped.scaleY,
          bounds: {
            ...activeDrag.snapshot.bounds,
            x: unsnapped.boundsX,
            y: unsnapped.boundsY,
          },
        };
        const subjectAabb = computeTransformOverlayRect(previewNode);
        const result = computeNodeAlignmentSnap({
          subjectAabb,
          documentNodes: docNodes,
          excludeNodeIds: new Set([activeDrag.nodeId]),
          gridUnit: ctx.engine.getEffectiveGridUnit(),
          thresholdWorld: thresholdWorldFromZoom(getViewportZoom(ctx)),
          resizeFreeEdges: resizeFreeEdgesFromHandleAnchor(
            activeDrag.snapshot.handleLocal,
            activeDrag.snapshot.anchorLocal,
          ),
          spatialIndex: ctx.engine.getSpatialIndex(),
          nodeIndex: ctx.engine.getNodeIndex(),
          viewportBounds: ctx.viewportBounds(),
        });
        cursorWorld = { x: rawCursor.x + result.dx, y: rawCursor.y + result.dy };
        ctx.engine.setSnapGuides(peerOnlyGuides(result.guides));
        ctx.engine.setDragPerimeter({
          x: subjectAabb.x + result.dx,
          y: subjectAabb.y + result.dy,
          width: subjectAabb.width,
          height: subjectAabb.height,
        });
      } else {
        ctx.engine.setSnapGuides(null);
        const unsnapped = computeResizePreview(activeDrag.snapshot, rawCursor, { lockAspectRatio });
        const previewNode = {
          ...node,
          scaleX: unsnapped.scaleX,
          scaleY: unsnapped.scaleY,
          bounds: {
            ...activeDrag.snapshot.bounds,
            x: unsnapped.boundsX,
            y: unsnapped.boundsY,
          },
        };
        ctx.engine.setDragPerimeter(computeTransformOverlayRect(previewNode));
      }

      const pose = computeResizePreview(activeDrag.snapshot, cursorWorld, { lockAspectRatio });

      ctx.engine.gestureSession.preview((store) => {
        store.updateNode(activeDrag.nodeId, {
          scaleX: pose.scaleX,
          scaleY: pose.scaleY,
          bounds: {
            ...activeDrag.snapshot.bounds,
            x: pose.boundsX,
            y: pose.boundsY,
          },
        });
      });
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      drag = null;
      ctx.engine.setSnapGuides(null);
      ctx.engine.setDragPerimeter(null);

      if (!ctx.engine.gestureSession.isActive()) return;

      if (activeDrag.mode === "group") {
        const entries = activeDrag.snapshot.nodeSnapshots.map((snap) => {
          const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === snap.nodeId);
          return {
            nodeId: snap.nodeId,
            previous: {
              scaleX: snap.scaleX,
              scaleY: snap.scaleY,
              boundsX: snap.bounds.x,
              boundsY: snap.bounds.y,
            },
            next: {
              scaleX: node?.scaleX ?? snap.scaleX,
              scaleY: node?.scaleY ?? snap.scaleY,
              boundsX: node?.bounds.x ?? snap.bounds.x,
              boundsY: node?.bounds.y ?? snap.bounds.y,
            },
          };
        });
        const command = createResizeNodesCommand(entries, activeDrag.snapshot.axis);
        ctx.engine.commitGesture(command);
        return;
      }

      const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === activeDrag.nodeId);
      if (node === undefined) {
        ctx.engine.cancelGesture();
        return;
      }

      const previous = {
        scaleX: activeDrag.snapshot.scaleX,
        scaleY: activeDrag.snapshot.scaleY,
        boundsX: activeDrag.snapshot.bounds.x,
        boundsY: activeDrag.snapshot.bounds.y,
      };
      const next = {
        scaleX: node.scaleX,
        scaleY: node.scaleY,
        boundsX: node.bounds.x,
        boundsY: node.bounds.y,
      };
      const command = new ResizeNodeCommand(
        activeDrag.nodeId,
        previous,
        next,
        activeDrag.snapshot.axis,
      );
      ctx.engine.commitGesture(command);
    },
  };
}

/** Re-export for overlay tests. */
export { groupResizeHandlePositions };
