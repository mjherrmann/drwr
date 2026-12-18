/**
 * Transform-aware node hit test (OBB).
 *
 * Fast-rejects using the axis-aligned bounding box of the rotated corners, then
 * tests precise oriented/scaled-rectangle containment. Optional plugin refinement
 * may extend the hit region beyond the transformed rect.
 */

import { boundingBoxOfPoints, pointInRect } from "../../geometry/rect";
import { getTransformedCorners, mapLocalToWorld, pointInTransformedRect } from "../../geometry/transform";
import type { NodeRegistry } from "../../plugins";
import type { NodeRecord, Point } from "../../types";

import { minDistanceToClosedPolygon } from "./pathSampling";

/** Default axis-aligned outline ring for rect-shaped nodes (local space). */
export function defaultRectOutlineRing(node: NodeRecord): readonly Point[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

function outlineRingLocal(node: NodeRecord, registry: NodeRegistry): readonly Point[] {
  const typeDef = registry.get(node.type);
  return typeDef?.getOutlineRing?.(node) ?? defaultRectOutlineRing(node);
}

function outlineRingWorld(node: NodeRecord, registry: NodeRegistry): readonly Point[] {
  return outlineRingLocal(node, registry).map((vertex) => mapLocalToWorld(vertex, node));
}

/** Shortest world-space distance from `worldPoint` to the node outline. */
export function nodePerimeterDistanceWorld(
  node: NodeRecord,
  worldPoint: Point,
  registry: NodeRegistry,
): number {
  return minDistanceToClosedPolygon(worldPoint, outlineRingWorld(node, registry));
}

/**
 * True when the pointer is on the shape body or within `slopWorld` of the outline.
 */
export function nodeHoverBandHitTest(
  node: NodeRecord,
  worldPoint: Point,
  slopWorld: number,
  registry: NodeRegistry,
): boolean {
  if (nodeHitTest(node, worldPoint, registry)) return true;
  return nodePerimeterDistanceWorld(node, worldPoint, registry) <= slopWorld;
}

/** Topmost node whose hover band contains `worldPoint`. */
export function findTopmostNodeInHoverBand(
  doc: { readonly nodes: readonly NodeRecord[] },
  registry: NodeRegistry,
  worldPoint: Point,
  slopWorld: number,
): NodeRecord | null {
  let best: { readonly node: NodeRecord; readonly index: number } | null = null;
  for (let index = 0; index < doc.nodes.length; index += 1) {
    const node = doc.nodes[index]!;
    if (!nodeHoverBandHitTest(node, worldPoint, slopWorld, registry)) continue;
    if (
      best === null ||
      node.zIndex > best.node.zIndex ||
      (node.zIndex === best.node.zIndex && index > best.index)
    ) {
      best = { node, index };
    }
  }
  return best?.node ?? null;
}

export function nodeHitTest(
  node: NodeRecord,
  worldPoint: Point,
  registry: NodeRegistry,
): boolean {
  const corners = getTransformedCorners(node);
  const aabb = boundingBoxOfPoints(corners);
  if (!pointInRect(worldPoint, aabb)) return false;

  if (pointInTransformedRect(worldPoint, node)) return true;

  return registry.hitTest(node, worldPoint);
}
