/**
 * MoveNodeTool — drag-to-move with Gesture_Session coalescing and alignment snap.
 */

import { POINTER_DRAG_THRESHOLD_PX, SELECT_TOOL_ID, SNAP_THRESHOLD_SCREEN_PX } from "../config";
import { MoveNodeCommand } from "../commands/nodeCommands";
import {
  createDuplicateNodeCommand,
  defaultDuplicateOffset,
} from "../commands/duplicateNode";
import {
  createDuplicateSelectionCommand,
  duplicateSelectionNodeIds,
  duplicateSelectionConnectorIds,
} from "../commands/duplicateSelection";
import { createSendToBackCommand } from "../commands/zOrder";
import {
  captureNodePoseSnapshots,
  computeGroupMovePreview,
  computeNodeAlignmentSnap,
  connectorHasTranslateableGeometry,
  peerOnlyGuides,
  pointInRect,
  resolveFrameContentConnectors,
  resolveFrameContents,
  translateConnectorGeometry,
  unionTransformOverlayAabb,
  type NodePoseSnapshot,
} from "../geometry";
import {
  createMoveNodesCommand,
  type ConnectorMoveEntry,
} from "../history";
import { isAdditiveModifier } from "../plugins/builtinTools";
import type { CanvasTool, ToolContext } from "../plugins/types";
import { computeTransformOverlayRect } from "../render";
import { selectionTouchesLockedContent } from "../selection/lockGates";
import { computeGroupBounds, replaceSelectionFromHit } from "../selection/selectionUtils";
import type {
  ConnectorId,
  ConnectorRecord,
  EndpointRef,
  NodeId,
  NodeRecord,
  Point,
  Rect,
} from "../types";
import { findNearestPortOnNodeForConnect } from "../viewport/portHitTest";
import { armSelectionBoundsGesture, resetEmptyClickState } from "./emptyClickState";
import {
  getSelectedNodes,
  getViewportZoom,
  isGroupSelectionDrag,
  outermostGroupForNode,
} from "./toolUtils";

/** History label for sole-frame Frame_Move (spatial contents + optional send-to-back). */
const FRAME_MOVE_HISTORY_LABEL = "Move frame";

function isSoleFrameSelection(ctx: ToolContext, frameId: NodeId): boolean {
  const selection = ctx.engine.getSelection();
  return (
    selection.nodeIds.length === 1 &&
    selection.nodeIds[0] === frameId &&
    selection.connectorIds.length === 0 &&
    selection.groupIds.length === 0
  );
}

/** After a Frame_Move commit, push the frame under all shapes when it has contents. */
function sendFrameBehindContentsIfNeeded(ctx: ToolContext, frameId: NodeId): void {
  const registry = ctx.engine.pluginHost.nodeRegistry;
  const doc = ctx.engine.documentStore.getDocument();
  if (resolveFrameContents(doc, frameId).length === 0) return;
  const zCmd = createSendToBackCommand(ctx.engine.documentStore, frameId, registry);
  if (zCmd !== null) {
    ctx.engine.execute(zCmd);
  }
}

function editGateBlocksTransform(ctx: ToolContext): boolean {
  return selectionTouchesLockedContent(
    ctx.engine.getSelection(),
    ctx.engine.documentStore.getDocument(),
  );
}

export const MOVE_NODE_TOOL_ID = "move-node";

interface SingleDragState {
  readonly mode: "single";
  readonly nodeId: NodeId;
  readonly pointerId: number;
  readonly startWorld: Point;
  readonly startBounds: Rect;
  readonly moved: boolean;
}

interface ConnectorPoseSnapshot {
  readonly connectorId: ConnectorId;
  readonly source: EndpointRef;
  readonly target: EndpointRef;
  readonly waypoints: readonly Point[];
}

interface GroupDragState {
  readonly mode: "group";
  readonly primaryId: NodeId;
  readonly pointerId: number;
  readonly startWorld: Point;
  readonly snapshots: readonly NodePoseSnapshot[];
  readonly moved: boolean;
  /** History label for the committed moveNodes command. */
  readonly historyLabel?: string;
  /** Frame_Move: free ends / waypoints that translate with contents. */
  readonly connectorSnapshots?: readonly ConnectorPoseSnapshot[];
}

type DragState = SingleDragState | GroupDragState;

function thresholdWorldFromZoom(zoom: number): number {
  return zoom > 0 ? SNAP_THRESHOLD_SCREEN_PX / zoom : SNAP_THRESHOLD_SCREEN_PX;
}

function captureConnectorPoseSnapshots(
  connectors: readonly ConnectorRecord[],
): readonly ConnectorPoseSnapshot[] {
  return connectors.map((connector) => ({
    connectorId: connector.id,
    source: connector.source,
    target: connector.target,
    waypoints: connector.waypoints.map((point) => ({ ...point })),
  }));
}

function beginGroupDrag(
  ctx: ToolContext,
  primaryId: NodeId,
  pointerId: number,
  startWorld: Point,
  snapshots: readonly NodePoseSnapshot[],
  historyLabel?: string,
  connectorSnapshots?: readonly ConnectorPoseSnapshot[],
): GroupDragState {
  // Claim the gesture immediately so marquee/select skip empty-canvas handling
  // for presses in the group AABB (including gaps between shapes).
  if (!ctx.engine.gestureSession.isActive()) {
    ctx.engine.beginGesture("moveNodes", primaryId);
  }
  armSelectionBoundsGesture();
  const base: GroupDragState = {
    mode: "group",
    primaryId,
    pointerId,
    startWorld,
    snapshots,
    moved: false,
  };
  const withLabel =
    historyLabel === undefined ? base : { ...base, historyLabel };
  return connectorSnapshots === undefined || connectorSnapshots.length === 0
    ? withLabel
    : { ...withLabel, connectorSnapshots };
}

function duplicateGroupSelection(
  ctx: ToolContext,
  nodeIds: readonly NodeId[],
  startWorld: Point,
  pointerId: number,
): GroupDragState | null {
  const gridUnitPx = ctx.engine.getEffectiveGridUnit();
  const dupCmd = createDuplicateSelectionCommand(
    ctx.engine.pluginHost.nodeRegistry,
    ctx.engine.documentStore,
    nodeIds,
    defaultDuplicateOffset(gridUnitPx),
  );
  if (dupCmd === null) return null;

  ctx.engine.execute(dupCmd);
  const cloneIds = duplicateSelectionNodeIds(dupCmd);
  const cloneConnectorIds = duplicateSelectionConnectorIds(dupCmd);
  ctx.engine.setSelection({ nodeIds: cloneIds, connectorIds: cloneConnectorIds, groupIds: [] });

  const clones = cloneIds
    .map((id) => ctx.engine.documentStore.getDocument().nodes.find((node) => node.id === id))
    .filter((node): node is NonNullable<typeof node> => node !== undefined);
  if (clones.length === 0) return null;

  const dragState = beginGroupDrag(
    ctx,
    cloneIds[0]!,
    pointerId,
    startWorld,
    captureNodePoseSnapshots(clones),
  );
  return dragState;
}

export function createMoveNodeTool(): CanvasTool {
  let drag: DragState | null = null;

  return {
    id: MOVE_NODE_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const hit = ctx.hitTest(world);
      const doc = ctx.engine.documentStore.getDocument();
      const selectedNodes = getSelectedNodes(ctx);
      const zoom = getViewportZoom(ctx);
      const isMultiSelect = selectedNodes.length >= 2;
      const groupBounds = isMultiSelect ? computeGroupBounds(selectedNodes, zoom) : null;
      const inGroupBounds =
        groupBounds !== null && pointInRect(world, groupBounds);

      if (event.altKey) {
        if (editGateBlocksTransform(ctx)) return;
        if (
          isMultiSelect &&
          (inGroupBounds ||
            (hit?.kind === "node" && isGroupSelectionDrag(ctx, hit.nodeId)))
        ) {
          const nodeIds = selectedNodes.map((node) => node.id);
          const groupDrag = duplicateGroupSelection(
            ctx,
            nodeIds,
            world,
            event.pointerId,
          );
          if (groupDrag !== null) {
            drag = groupDrag;
          }
          return;
        }

        if (hit?.kind !== "node") return;

        const gridUnitPx = ctx.engine.getEffectiveGridUnit();
        const dupCmd = createDuplicateNodeCommand(
          ctx.engine.pluginHost.nodeRegistry,
          ctx.engine.documentStore,
          hit.nodeId,
          defaultDuplicateOffset(gridUnitPx),
        );
        if (dupCmd === null) return;

        ctx.engine.execute(dupCmd);
        const cloneId = dupCmd.node.id;
        ctx.engine.setSelection({ nodeIds: [cloneId], connectorIds: [], groupIds: [] });

        const clone = ctx.engine.documentStore
          .getDocument()
          .nodes.find((n) => n.id === cloneId);
        if (clone === undefined) return;

        drag = {
          mode: "single",
          nodeId: cloneId,
          pointerId: event.pointerId,
          startWorld: world,
          startBounds: { ...clone.bounds },
          moved: false,
        };
        ctx.engine.beginGesture("moveNode", cloneId);
        return;
      }

      // Cmd/Ctrl (or sticky multi-select): leave the pointer to selectTool so
      // membership toggles in/out. Group move would otherwise beginGesture and
      // skip select entirely.
      if (isAdditiveModifier(event, ctx.engine)) return;

      if (hit?.kind !== "node") {
        if (inGroupBounds && isMultiSelect) {
          if (editGateBlocksTransform(ctx)) return;
          drag = beginGroupDrag(
            ctx,
            selectedNodes[0]!.id,
            event.pointerId,
            world,
            captureNodePoseSnapshots(selectedNodes),
          );
        }
        return;
      }

      // Port magnets on this node are more specific — connect owns them.
      if (
        findNearestPortOnNodeForConnect(
          doc,
          ctx.engine.pluginHost.nodeRegistry,
          world,
          hit.nodeId,
          zoom,
        ) !== null
      ) {
        return;
      }

      const node = doc.nodes.find((n) => n.id === hit.nodeId);
      if (node === undefined) return;

      // Group_Promotion: first click-drag on a grouped leaf selects the unit and moves all leaves.
      // Selection/promotion stays allowed for locked units; only the drag is gated.
      const outermost = outermostGroupForNode(ctx, hit.nodeId);
      if (outermost !== null) {
        const current = ctx.engine.getSelection();
        const alreadyUnit =
          current.groupIds.length === 1 &&
          current.groupIds[0] === outermost &&
          current.nodeIds.length === 0 &&
          current.connectorIds.length === 0;
        if (!alreadyUnit) {
          ctx.engine.setSelection(
            replaceSelectionFromHit({ kind: "node", nodeId: hit.nodeId }, doc),
          );
        }
        if (editGateBlocksTransform(ctx)) return;
        const unitLeaves = getSelectedNodes(ctx);
        if (unitLeaves.length >= 2) {
          drag = beginGroupDrag(
            ctx,
            hit.nodeId,
            event.pointerId,
            world,
            captureNodePoseSnapshots(unitLeaves),
          );
          return;
        }
      }

      if (editGateBlocksTransform(ctx)) return;

      // Frame_Move wins when the pointer targets a frame — even if other nodes are
      // still selected (e.g. after dragging one content shape off). Multi-select
      // without spatial expand only applies when dragging a non-frame selected item
      // (or the group-bounds gap), see isGroupSelectionDrag below.
      if (
        ctx.engine.pluginHost.nodeRegistry.get(node.type)?.stackBand === "frame"
      ) {
        if (!isSoleFrameSelection(ctx, hit.nodeId)) {
          ctx.engine.setSelection(
            replaceSelectionFromHit({ kind: "node", nodeId: hit.nodeId }, doc),
          );
        }
        // Live document: membership is last committed geometry (pointer-up), not a
        // stale snapshot from earlier in this handler.
        const liveDoc = ctx.engine.documentStore.getDocument();
        const frameNode = liveDoc.nodes.find((n) => n.id === hit.nodeId);
        if (frameNode === undefined) return;
        const contentIds = resolveFrameContents(liveDoc, hit.nodeId);
        const moveNodes = [frameNode];
        for (const contentId of contentIds) {
          const content = liveDoc.nodes.find((n) => n.id === contentId);
          if (content !== undefined) moveNodes.push(content);
        }
        const connectorIds = resolveFrameContentConnectors(
          liveDoc,
          hit.nodeId,
          contentIds,
        );
        const moveConnectors = connectorIds
          .map((id) => liveDoc.connectors.find((c) => c.id === id))
          .filter(
            (connector): connector is ConnectorRecord =>
              connector !== undefined && connectorHasTranslateableGeometry(connector),
          );
        drag = beginGroupDrag(
          ctx,
          hit.nodeId,
          event.pointerId,
          world,
          captureNodePoseSnapshots(moveNodes),
          FRAME_MOVE_HISTORY_LABEL,
          captureConnectorPoseSnapshots(moveConnectors),
        );
        return;
      }

      if (isGroupSelectionDrag(ctx, hit.nodeId)) {
        drag = beginGroupDrag(
          ctx,
          hit.nodeId,
          event.pointerId,
          world,
          captureNodePoseSnapshots(selectedNodes),
        );
        return;
      }

      drag = {
        mode: "single",
        nodeId: hit.nodeId,
        pointerId: event.pointerId,
        startWorld: world,
        startBounds: { ...node.bounds },
        moved: false,
      };
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const dx = world.x - drag.startWorld.x;
      const dy = world.y - drag.startWorld.y;

      const screenStart = ctx.worldToScreen(drag.startWorld);
      const screenNow = ctx.worldToScreen(world);
      const screenDist = Math.hypot(screenNow.x - screenStart.x, screenNow.y - screenStart.y);
      if (screenDist < POINTER_DRAG_THRESHOLD_PX && !drag.moved) return;

      if (drag.mode === "group") {
        const groupDrag = drag;
        if (!ctx.engine.gestureSession.isActive()) {
          ctx.engine.beginGesture("moveNodes", groupDrag.primaryId);
        }

        let worldDelta: Point = { x: dx, y: dy };
        const grid = ctx.engine.documentStore.getDocument().grid;
        const docNodes = ctx.engine.documentStore.getDocument().nodes;
        if (grid.snapEnabled) {
          const previewNodes: NodeRecord[] = [];
          for (const snap of groupDrag.snapshots) {
            const node = docNodes.find((n) => n.id === snap.nodeId);
            if (node === undefined) continue;
            previewNodes.push({
              ...node,
              bounds: {
                ...snap.bounds,
                x: snap.bounds.x + dx,
                y: snap.bounds.y + dy,
              },
            });
          }
          if (previewNodes.length > 0) {
            const subjectAabb = unionTransformOverlayAabb(previewNodes);
            const result = computeNodeAlignmentSnap({
              subjectAabb,
              documentNodes: docNodes,
              excludeNodeIds: new Set(groupDrag.snapshots.map((s) => s.nodeId)),
              gridUnit: ctx.engine.getEffectiveGridUnit(),
              thresholdWorld: thresholdWorldFromZoom(getViewportZoom(ctx)),
              spatialIndex: ctx.engine.getSpatialIndex(),
              nodeIndex: ctx.engine.getNodeIndex(),
              viewportBounds: ctx.viewportBounds(),
            });
            worldDelta = { x: dx + result.dx, y: dy + result.dy };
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
          // Still show perimeter guides even with snap off
          const previewNodes: NodeRecord[] = [];
          for (const snap of groupDrag.snapshots) {
            const node = docNodes.find((n) => n.id === snap.nodeId);
            if (node === undefined) continue;
            previewNodes.push({
              ...node,
              bounds: {
                ...snap.bounds,
                x: snap.bounds.x + dx,
                y: snap.bounds.y + dy,
              },
            });
          }
          if (previewNodes.length > 0) {
            const aabb = unionTransformOverlayAabb(previewNodes);
            ctx.engine.setDragPerimeter(aabb);
          }
        }

        const preview = computeGroupMovePreview(groupDrag.snapshots, worldDelta);
        const activeGroupDrag = { ...groupDrag, moved: true };
        drag = activeGroupDrag;
        ctx.engine.gestureSession.preview((store) => {
          store.updateNodes(
            activeGroupDrag.snapshots.flatMap((snap) => {
              const delta = preview.deltas.get(snap.nodeId);
              if (delta === undefined) return [];
              return [
                {
                  id: snap.nodeId,
                  patch: {
                    bounds: {
                      ...snap.bounds,
                      x: snap.bounds.x + delta.x,
                      y: snap.bounds.y + delta.y,
                    },
                  },
                },
              ];
            }),
          );
          const connectorSnapshots = activeGroupDrag.connectorSnapshots;
          if (connectorSnapshots !== undefined && connectorSnapshots.length > 0) {
            // Frame_Move uses a uniform world delta for every content node.
            const sampleDelta = preview.deltas.get(activeGroupDrag.primaryId) ?? worldDelta;
            for (const snap of connectorSnapshots) {
              store.updateConnector(
                snap.connectorId,
                translateConnectorGeometry(snap, sampleDelta.x, sampleDelta.y),
              );
            }
          }
        });
        return;
      }

      const singleDrag = drag;
      if (!ctx.engine.gestureSession.isActive()) {
        ctx.engine.beginGesture("moveNode", singleDrag.nodeId);
      }

      const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === singleDrag.nodeId);
      if (node === undefined) return;

      let nextBounds: Rect = {
        ...singleDrag.startBounds,
        x: singleDrag.startBounds.x + dx,
        y: singleDrag.startBounds.y + dy,
      };

      const grid = ctx.engine.documentStore.getDocument().grid;
      if (grid.snapEnabled) {
        const previewNode = { ...node, bounds: nextBounds };
        const subjectAabb = computeTransformOverlayRect(previewNode);
        const result = computeNodeAlignmentSnap({
          subjectAabb,
          documentNodes: ctx.engine.documentStore.getDocument().nodes,
          excludeNodeIds: new Set([singleDrag.nodeId]),
          gridUnit: ctx.engine.getEffectiveGridUnit(),
          thresholdWorld: thresholdWorldFromZoom(getViewportZoom(ctx)),
          spatialIndex: ctx.engine.getSpatialIndex(),
          nodeIndex: ctx.engine.getNodeIndex(),
          viewportBounds: ctx.viewportBounds(),
        });
        nextBounds = {
          ...nextBounds,
          x: nextBounds.x + result.dx,
          y: nextBounds.y + result.dy,
        };
        ctx.engine.setSnapGuides(peerOnlyGuides(result.guides));
        ctx.engine.setDragPerimeter({
          x: subjectAabb.x + result.dx,
          y: subjectAabb.y + result.dy,
          width: subjectAabb.width,
          height: subjectAabb.height,
        });
      } else {
        ctx.engine.setSnapGuides(null);
        const previewNode = { ...node, bounds: nextBounds };
        ctx.engine.setDragPerimeter(computeTransformOverlayRect(previewNode));
      }

      drag = { ...singleDrag, moved: true };
      ctx.engine.gestureSession.preview((store) => {
        store.updateNode(singleDrag.nodeId, { bounds: nextBounds });
      });
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (drag === null || event.pointerId !== drag.pointerId) return;

      const activeDrag = drag;
      drag = null;
      resetEmptyClickState();
      ctx.engine.setSnapGuides(null);
      ctx.engine.setDragPerimeter(null);

      if (!activeDrag.moved) {
        if (ctx.engine.gestureSession.isActive()) {
          ctx.engine.cancelGesture();
        }
        return;
      }

      if (!ctx.engine.gestureSession.isActive()) return;

      if (activeDrag.mode === "group") {
        const entries = activeDrag.snapshots.map((snap) => {
          const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === snap.nodeId);
          return {
            nodeId: snap.nodeId,
            previousBounds: snap.bounds,
            nextBounds: node?.bounds ?? snap.bounds,
          };
        });
        const connectorEntries: ConnectorMoveEntry[] = [];
        const connectorSnapshots = activeDrag.connectorSnapshots ?? [];
        if (connectorSnapshots.length > 0) {
          const primarySnap = activeDrag.snapshots.find(
            (snap) => snap.nodeId === activeDrag.primaryId,
          );
          const primaryLive = ctx.engine.documentStore
            .getDocument()
            .nodes.find((node) => node.id === activeDrag.primaryId);
          const dx = (primaryLive?.bounds.x ?? 0) - (primarySnap?.bounds.x ?? 0);
          const dy = (primaryLive?.bounds.y ?? 0) - (primarySnap?.bounds.y ?? 0);
          for (const snap of connectorSnapshots) {
            // Restore pre-gesture geometry so invertBatch(before) sees true prior
            // waypoints/free ends (preview already applied the delta in-store).
            ctx.engine.documentStore.updateConnector(snap.connectorId, {
              source: snap.source,
              target: snap.target,
              waypoints: snap.waypoints,
            });
            const next = translateConnectorGeometry(snap, dx, dy);
            connectorEntries.push({
              connectorId: snap.connectorId,
              previousSource: snap.source,
              previousTarget: snap.target,
              previousWaypoints: snap.waypoints,
              nextSource: next.source,
              nextTarget: next.target,
              nextWaypoints: next.waypoints,
            });
          }
        }
        const command = createMoveNodesCommand(
          entries,
          activeDrag.historyLabel ?? "Move nodes",
          connectorEntries,
        );
        ctx.engine.commitGesture(command);
        if (activeDrag.historyLabel === FRAME_MOVE_HISTORY_LABEL) {
          sendFrameBehindContentsIfNeeded(ctx, activeDrag.primaryId);
        }
        return;
      }

      const node = ctx.engine.documentStore.getDocument().nodes.find((n) => n.id === activeDrag.nodeId);
      if (node === undefined) {
        ctx.engine.cancelGesture();
        return;
      }

      const command = new MoveNodeCommand(activeDrag.nodeId, activeDrag.startBounds, {
        ...node.bounds,
      });
      ctx.engine.commitGesture(command);
    },
  };
}
