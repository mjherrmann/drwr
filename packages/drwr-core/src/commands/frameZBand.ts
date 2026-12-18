/**
 * Frame_Z_Band stacking helpers.
 *
 * Frame-band nodes stay below all non-frame nodes and connectors. Relative
 * order among frames is preserved by densify / z-order clamps.
 */

import type { SceneZIndexEntry } from "../history";
import type { NodeRegistry } from "../plugins/types";
import type { SceneDrawItem } from "../render/scene";
import type { DiagramDocument, NodeRecord } from "../types";

/** True when the node type uses `stackBand: "frame"`. */
export function isFrameStackNode(node: NodeRecord, registry: NodeRegistry): boolean {
  return registry.get(node.type)?.stackBand === "frame";
}

/** Plan for inserting one or more frame-band nodes without colliding with rest. */
export interface FrameBandInsertPlan {
  readonly firstZ: number;
  readonly restBumps: readonly SceneZIndexEntry[];
}

/**
 * Choose the first frame-band zIndex and, when the gap to the rest band is
 * closed, bump every non-frame node/connector so new frames stay strictly below.
 */
export function planFrameBandInsert(
  document: DiagramDocument,
  registry: NodeRegistry,
  frameCount: number,
): FrameBandInsertPlan {
  const firstZ = nextFrameBandZIndex(document, registry);
  if (frameCount <= 0) {
    return { firstZ, restBumps: [] };
  }

  const neededMinRest = firstZ + frameCount;
  let minNonFrameZ = Number.POSITIVE_INFINITY;
  for (const node of document.nodes) {
    if (!isFrameStackNode(node, registry)) {
      minNonFrameZ = Math.min(minNonFrameZ, node.zIndex);
    }
  }
  for (const connector of document.connectors) {
    minNonFrameZ = Math.min(minNonFrameZ, connector.zIndex);
  }

  if (!Number.isFinite(minNonFrameZ) || minNonFrameZ >= neededMinRest) {
    return { firstZ, restBumps: [] };
  }

  const delta = neededMinRest - minNonFrameZ;
  const restBumps: SceneZIndexEntry[] = [];
  for (const node of document.nodes) {
    if (isFrameStackNode(node, registry)) continue;
    restBumps.push({
      kind: "node",
      id: node.id,
      previousZIndex: node.zIndex,
      newZIndex: node.zIndex + delta,
    });
  }
  for (const connector of document.connectors) {
    restBumps.push({
      kind: "connector",
      id: connector.id,
      previousZIndex: connector.zIndex,
      newZIndex: connector.zIndex + delta,
    });
  }
  return { firstZ, restBumps };
}

/** True when a paint-stack item is a frame-band node. */
export function isFrameStackItem(item: SceneDrawItem, registry: NodeRegistry): boolean {
  return item.kind === "node" && isFrameStackNode(item.node, registry);
}

/**
 * Partition into frames (stable relative order) then rest (non-frame nodes +
 * connectors, stable relative order).
 */
export function partitionStackByFrameBand(
  stack: readonly SceneDrawItem[],
  registry: NodeRegistry,
): SceneDrawItem[] {
  const frames: SceneDrawItem[] = [];
  const rest: SceneDrawItem[] = [];
  for (const item of stack) {
    if (isFrameStackItem(item, registry)) {
      frames.push(item);
    } else {
      rest.push(item);
    }
  }
  return [...frames, ...rest];
}

/** Count of frame-band nodes in the stack (connectors never count). */
export function countFrameStackItems(
  stack: readonly SceneDrawItem[],
  registry: NodeRegistry,
): number {
  let count = 0;
  for (const item of stack) {
    if (isFrameStackItem(item, registry)) count += 1;
  }
  return count;
}

/**
 * Clamp a desired stack index so frames stay in the frame band and non-frames
 * stay in the rest band.
 */
export function clampStackIndexForBand(
  stack: readonly SceneDrawItem[],
  fromIndex: number,
  toIndex: number,
  registry: NodeRegistry,
): number {
  const item = stack[fromIndex];
  if (item === undefined) {
    return Math.max(0, Math.min(stack.length - 1, toIndex));
  }
  const frameCount = countFrameStackItems(stack, registry);
  if (isFrameStackItem(item, registry)) {
    const maxFrame = Math.max(0, frameCount - 1);
    return Math.max(0, Math.min(maxFrame, toIndex));
  }
  return Math.max(frameCount, Math.min(stack.length - 1, toIndex));
}

/**
 * Next zIndex at the top of the frame band (still at or below the lowest
 * non-frame item). Empty document → `0`.
 */
export function nextFrameBandZIndex(
  document: DiagramDocument,
  registry: NodeRegistry,
): number {
  let maxFrameZ = -1;
  let minNonFrameZ = Number.POSITIVE_INFINITY;

  for (const node of document.nodes) {
    if (isFrameStackNode(node, registry)) {
      maxFrameZ = Math.max(maxFrameZ, node.zIndex);
    } else {
      minNonFrameZ = Math.min(minNonFrameZ, node.zIndex);
    }
  }
  for (const connector of document.connectors) {
    minNonFrameZ = Math.min(minNonFrameZ, connector.zIndex);
  }

  const next = maxFrameZ + 1;
  if (!Number.isFinite(minNonFrameZ)) {
    return next;
  }
  return Math.min(next, minNonFrameZ);
}
