/**
 * Group transform preview math — uniform move, anchor-stable resize, and pivot
 * rotation for multi-selected nodes.
 */

import { MAX_NODE_SCALE, MIN_NODE_SCALE } from "../config";
import type { NodeId, NodeRecord, Point, Rect, ScaleAxis } from "../types";
import {
  buildResizeStartSnapshot,
  computeResizePreview,
  type ResizeHandleId,
  type ResizePreviewOptions,
  type ResizePreviewPose,
  type ResizeStartSnapshot,
} from "./resize";
import { normalizeAngle, rectCenter, rotatePoint } from "./rotation";
import { mapLocalToWorld, scalePoint } from "./transform";

export interface NodePoseSnapshot {
  readonly nodeId: NodeId;
  readonly bounds: Rect;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotation: number;
  readonly originWorld: Point;
}

export interface GroupMovePreview {
  readonly deltas: ReadonlyMap<NodeId, Point>;
}

export interface GroupResizeStartSnapshot {
  readonly groupBounds: Rect;
  readonly handleId: ResizeHandleId;
  readonly axis: ScaleAxis;
  readonly anchorWorld: Point;
  readonly resizeSnapshot: ResizeStartSnapshot;
  readonly nodeSnapshots: readonly NodePoseSnapshot[];
}

export interface GroupRotateStartSnapshot {
  readonly pivotWorld: Point;
  readonly startAngle: number;
  readonly nodeSnapshots: readonly NodePoseSnapshot[];
}

function clampScale(value: number): number {
  return Math.min(MAX_NODE_SCALE, Math.max(MIN_NODE_SCALE, value));
}

/** Solve bounds origin so mapLocalToWorld({0,0}) equals the given world origin. */
function solveBoundsOrigin(
  originWorld: Point,
  bounds: Rect,
  scaleX: number,
  scaleY: number,
  rotation: number,
): { readonly boundsX: number; readonly boundsY: number } {
  const pivot = { x: bounds.width / 2, y: bounds.height / 2 };
  const scaledOrigin = scalePoint({ x: 0, y: 0 }, pivot, scaleX, scaleY);
  const rotated = rotatePoint(scaledOrigin, pivot, rotation);
  return {
    boundsX: originWorld.x - rotated.x,
    boundsY: originWorld.y - rotated.y,
  };
}

/** Capture immutable pose snapshots for the given nodes at gesture start. */
export function captureNodePoseSnapshots(
  nodes: readonly NodeRecord[],
): readonly NodePoseSnapshot[] {
  return nodes.map((node) => ({
    nodeId: node.id,
    bounds: { ...node.bounds },
    scaleX: node.scaleX,
    scaleY: node.scaleY,
    rotation: node.rotation,
    originWorld: mapLocalToWorld({ x: 0, y: 0 }, node),
  }));
}

/** Uniform translation delta applied to every snapshot's bounds origin. */
export function computeGroupMovePreview(
  snapshots: readonly NodePoseSnapshot[],
  worldDelta: Point,
): GroupMovePreview {
  const deltas = new Map<NodeId, Point>();
  for (const snap of snapshots) {
    deltas.set(snap.nodeId, { x: worldDelta.x, y: worldDelta.y });
  }
  return { deltas };
}

/** Build group resize snapshot from axis-aligned group bounds and handle id. */
export function buildGroupResizeStartSnapshot(
  groupBounds: Rect,
  handleId: ResizeHandleId,
  nodes: readonly NodeRecord[],
): GroupResizeStartSnapshot {
  const syntheticNode: NodeRecord = {
    ...nodes[0]!,
    bounds: { ...groupBounds },
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
  };
  const resizeSnapshot = buildResizeStartSnapshot(syntheticNode, handleId);
  return {
    groupBounds: { ...groupBounds },
    handleId,
    axis: resizeSnapshot.axis,
    anchorWorld: resizeSnapshot.anchorWorld,
    resizeSnapshot,
    nodeSnapshots: captureNodePoseSnapshots(nodes),
  };
}

/** Preview per-node scale and bounds origin after a group resize cursor move. */
export function computeGroupResizePreview(
  snapshot: GroupResizeStartSnapshot,
  cursorWorld: Point,
  options: ResizePreviewOptions = {},
): ReadonlyMap<NodeId, ResizePreviewPose> {
  const groupPose = computeResizePreview(snapshot.resizeSnapshot, cursorWorld, options);
  const sx = groupPose.scaleX / snapshot.resizeSnapshot.scaleX;
  const sy = groupPose.scaleY / snapshot.resizeSnapshot.scaleY;
  const result = new Map<NodeId, ResizePreviewPose>();

  for (const snap of snapshot.nodeSnapshots) {
    const originWorld: Point = {
      x: snapshot.anchorWorld.x + (snap.originWorld.x - snapshot.anchorWorld.x) * sx,
      y: snapshot.anchorWorld.y + (snap.originWorld.y - snapshot.anchorWorld.y) * sy,
    };
    const scaleX = clampScale(snap.scaleX * sx);
    const scaleY = clampScale(snap.scaleY * sy);
    const { boundsX, boundsY } = solveBoundsOrigin(
      originWorld,
      snap.bounds,
      scaleX,
      scaleY,
      snap.rotation,
    );
    result.set(snap.nodeId, { scaleX, scaleY, boundsX, boundsY });
  }

  return result;
}

/** Build group rotate snapshot with pivot at group bounds center. */
export function buildGroupRotateStartSnapshot(
  groupBounds: Rect,
  nodes: readonly NodeRecord[],
  pointerWorld: Point,
): GroupRotateStartSnapshot {
  const pivotWorld = rectCenter(groupBounds);
  const startAngle = Math.atan2(
    pointerWorld.y - pivotWorld.y,
    pointerWorld.x - pivotWorld.x,
  );
  return {
    pivotWorld,
    startAngle,
    nodeSnapshots: captureNodePoseSnapshots(nodes),
  };
}

/** Preview per-node rotation and bounds origin after a group rotate cursor move. */
export function computeGroupRotatePreview(
  snapshot: GroupRotateStartSnapshot,
  pointerWorld: Point,
): ReadonlyMap<NodeId, { readonly rotation: number; readonly boundsX: number; readonly boundsY: number }> {
  const currentAngle = Math.atan2(
    pointerWorld.y - snapshot.pivotWorld.y,
    pointerWorld.x - snapshot.pivotWorld.x,
  );
  const deltaRad = currentAngle - snapshot.startAngle;
  const deltaDeg = (deltaRad * 180) / Math.PI;
  return computeGroupRotatePreviewWithDelta(snapshot, deltaDeg);
}

/** Preview per-node poses for an explicit rotation delta in degrees. */
export function computeGroupRotatePreviewWithDelta(
  snapshot: GroupRotateStartSnapshot,
  deltaDeg: number,
): ReadonlyMap<NodeId, { readonly rotation: number; readonly boundsX: number; readonly boundsY: number }> {
  const result = new Map<
    NodeId,
    { readonly rotation: number; readonly boundsX: number; readonly boundsY: number }
  >();

  for (const snap of snapshot.nodeSnapshots) {
    const centerWorld = rectCenter(snap.bounds);
    const centerPrime = rotatePoint(centerWorld, snapshot.pivotWorld, deltaDeg);
    const rotation = normalizeAngle(snap.rotation + deltaDeg);
    result.set(snap.nodeId, {
      rotation,
      boundsX: centerPrime.x - snap.bounds.width / 2,
      boundsY: centerPrime.y - snap.bounds.height / 2,
    });
  }

  return result;
}

/** World position of the group resize anchor (opposite handle corner). */
export function groupResizeAnchorWorld(snapshot: GroupResizeStartSnapshot): Point {
  return snapshot.anchorWorld;
}
