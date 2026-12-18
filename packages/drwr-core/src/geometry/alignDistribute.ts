/**
 * Pure align / distribute geometry for multi-node selection.
 *
 * Returns structural move entries (twin of NodeMoveEntry) without importing
 * history. Align/distribute reference Selection_Union_AABB (unpadded visual
 * union), never padded group chrome bounds.
 */

import { computeTransformOverlayRect } from "../render/transformOverlay";
import type { NodeId, NodeRecord, Rect } from "../types";
import { boundingBoxOfPoints, rectsEqual } from "./rect";

export type AlignDistributeOp =
  | "alignLeft"
  | "alignCenterX"
  | "alignRight"
  | "alignTop"
  | "alignCenterY"
  | "alignBottom"
  | "distributeHorizontal"
  | "distributeVertical";

/** Structural twin of NodeMoveEntry — kept in geometry to avoid history imports. */
export type AlignDistributeMove = {
  readonly nodeId: NodeId;
  readonly previousBounds: Rect;
  readonly nextBounds: Rect;
};

const EPSILON = 1e-9;

type Axis = "x" | "y";

type AlignOp = Exclude<AlignDistributeOp, "distributeHorizontal" | "distributeVertical">;

type SortedItem = {
  readonly node: NodeRecord;
  readonly aabb: Rect;
};

/** Visual AABB for one target (same as transform overlay rect). */
export function visualAabb(node: NodeRecord): Rect {
  return computeTransformOverlayRect(node);
}

/** Unpadded union of visual AABBs. Empty input → null. */
export function selectionUnionAabb(nodes: readonly NodeRecord[]): Rect | null {
  if (nodes.length === 0) {
    return null;
  }
  const points: { x: number; y: number }[] = [];
  for (const node of nodes) {
    const rect = visualAabb(node);
    points.push(
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    );
  }
  return boundingBoxOfPoints(points);
}

/**
 * Compute move entries for one operation.
 * Returns [] when nodes.length < 2, or when distribute and nodes.length < 3,
 * or when every entry would be a no-op.
 */
export function computeAlignDistributeMoves(
  op: AlignDistributeOp,
  nodes: readonly NodeRecord[],
): readonly AlignDistributeMove[] {
  if (isDistributeOp(op)) {
    if (nodes.length < 3) {
      return [];
    }
    return distributeAlongAxis(nodes, op === "distributeHorizontal" ? "x" : "y");
  }
  if (nodes.length < 2) {
    return [];
  }
  return computeAlignMoves(op, nodes);
}

function isDistributeOp(
  op: AlignDistributeOp,
): op is "distributeHorizontal" | "distributeVertical" {
  return op === "distributeHorizontal" || op === "distributeVertical";
}

function centerX(r: Rect): number {
  return r.x + r.width / 2;
}

function centerY(r: Rect): number {
  return r.y + r.height / 2;
}

function isNearlyZero(v: number): boolean {
  return Math.abs(v) < EPSILON;
}

function moveEntry(node: NodeRecord, dx: number, dy: number): AlignDistributeMove | null {
  if (isNearlyZero(dx) && isNearlyZero(dy)) {
    return null;
  }
  const previousBounds: Rect = { ...node.bounds };
  const nextBounds: Rect = {
    ...node.bounds,
    x: node.bounds.x + dx,
    y: node.bounds.y + dy,
  };
  if (rectsEqual(previousBounds, nextBounds)) {
    return null;
  }
  return { nodeId: node.id, previousBounds, nextBounds };
}

const ALIGN_DELTA: Record<AlignOp, (aabb: Rect, union: Rect) => { dx: number; dy: number }> = {
  alignLeft: (aabb, union) => ({ dx: union.x - aabb.x, dy: 0 }),
  alignCenterX: (aabb, union) => ({ dx: centerX(union) - centerX(aabb), dy: 0 }),
  alignRight: (aabb, union) => ({
    dx: union.x + union.width - (aabb.x + aabb.width),
    dy: 0,
  }),
  alignTop: (aabb, union) => ({ dx: 0, dy: union.y - aabb.y }),
  alignCenterY: (aabb, union) => ({ dx: 0, dy: centerY(union) - centerY(aabb) }),
  alignBottom: (aabb, union) => ({
    dx: 0,
    dy: union.y + union.height - (aabb.y + aabb.height),
  }),
};

function computeAlignMoves(
  op: AlignOp,
  nodes: readonly NodeRecord[],
): readonly AlignDistributeMove[] {
  const union = selectionUnionAabb(nodes);
  if (!union) {
    return [];
  }
  const deltaFn = ALIGN_DELTA[op];
  const moves: AlignDistributeMove[] = [];
  for (const node of nodes) {
    const { dx, dy } = deltaFn(visualAabb(node), union);
    const entry = moveEntry(node, dx, dy);
    if (entry) {
      moves.push(entry);
    }
  }
  return moves;
}

function sortByVisualCenter(nodes: readonly NodeRecord[], axis: Axis): SortedItem[] {
  const items: SortedItem[] = nodes.map((node) => ({ node, aabb: visualAabb(node) }));
  items.sort((a, b) => {
    const ca = axis === "x" ? centerX(a.aabb) : centerY(a.aabb);
    const cb = axis === "x" ? centerX(b.aabb) : centerY(b.aabb);
    if (ca !== cb) {
      return ca - cb;
    }
    if (a.node.id < b.node.id) {
      return -1;
    }
    if (a.node.id > b.node.id) {
      return 1;
    }
    return 0;
  });
  return items;
}

function edgeStart(aabb: Rect, axis: Axis): number {
  return axis === "x" ? aabb.x : aabb.y;
}

function edgeSize(aabb: Rect, axis: Axis): number {
  return axis === "x" ? aabb.width : aabb.height;
}

function distributeAlongAxis(
  nodes: readonly NodeRecord[],
  axis: Axis,
): readonly AlignDistributeMove[] {
  const sorted = sortByVisualCenter(nodes, axis);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const totalSpan = edgeStart(last.aabb, axis) + edgeSize(last.aabb, axis) - edgeStart(first.aabb, axis);
  let sumSizes = 0;
  for (const item of sorted) {
    sumSizes += edgeSize(item.aabb, axis);
  }
  const gap = (totalSpan - sumSizes) / (sorted.length - 1);

  const moves: AlignDistributeMove[] = [];
  let cursor = edgeStart(first.aabb, axis) + edgeSize(first.aabb, axis) + gap;

  for (let i = 1; i < sorted.length - 1; i += 1) {
    const item = sorted[i]!;
    const desiredStart = cursor;
    const delta = desiredStart - edgeStart(item.aabb, axis);
    const entry = axis === "x" ? moveEntry(item.node, delta, 0) : moveEntry(item.node, 0, delta);
    if (entry) {
      moves.push(entry);
    }
    cursor = desiredStart + edgeSize(item.aabb, axis) + gap;
  }

  return moves;
}
