/**
 * Node transform helpers: the single source of truth for mapping between a
 * node's local frame and world space (Requirement 7.9).
 *
 * The transform pivot is the center of Base_Bounds. The forward transform order
 * (matching Node_Shape_Group) is:
 *
 *   translate(bounds.x, bounds.y)
 *     → translate(w/2, h/2) → rotate(θ) → scale(sx, sy) → translate(-w/2, -h/2)
 *     → drawLocal in 0..w × 0..h
 *
 * `mapWorldToLocal` inverts this (untranslate → unrotate → unscale) so that hit
 * testing reduces to axis-aligned containment against Base_Bounds.
 */

import type { NodeRecord, Point } from "../types";
import {
  applyMatrix,
  composeMatrices,
  rotationMatrix,
  scaleMatrix,
  translationMatrix,
  type AffineMatrix,
} from "./matrix";
import { rotatePoint, unrotatePoint } from "./rotation";

/** Scale `point` around `pivot` by per-axis factors. */
export function scalePoint(point: Point, pivot: Point, scaleX: number, scaleY: number): Point {
  return {
    x: pivot.x + (point.x - pivot.x) * scaleX,
    y: pivot.y + (point.y - pivot.y) * scaleY,
  };
}

/** Inverse of {@link scalePoint}. Scale factors are assumed non-zero (clamped by the store). */
export function unscalePoint(point: Point, pivot: Point, scaleX: number, scaleY: number): Point {
  return {
    x: pivot.x + (point.x - pivot.x) / scaleX,
    y: pivot.y + (point.y - pivot.y) / scaleY,
  };
}

function localPivot(node: NodeRecord): Point {
  return { x: node.bounds.width / 2, y: node.bounds.height / 2 };
}

/**
 * Build the full local→world affine matrix for a node. Applying it to a local
 * point in `0..width × 0..height` yields the same result as {@link mapLocalToWorld}.
 */
export function buildNodeTransformMatrix(node: NodeRecord): AffineMatrix {
  const w = node.bounds.width;
  const h = node.bounds.height;
  return composeMatrices([
    translationMatrix(node.bounds.x, node.bounds.y),
    translationMatrix(w / 2, h / 2),
    rotationMatrix(node.rotation),
    scaleMatrix(node.scaleX, node.scaleY),
    translationMatrix(-w / 2, -h / 2),
  ]);
}

/** Map a local point (in Base_Bounds `0..w × 0..h` space) to world space. */
export function mapLocalToWorld(local: Point, node: NodeRecord): Point {
  const pivot = localPivot(node);
  const scaled = scalePoint(local, pivot, node.scaleX, node.scaleY);
  const rotated = rotatePoint(scaled, pivot, node.rotation);
  return { x: rotated.x + node.bounds.x, y: rotated.y + node.bounds.y };
}

/** Inverse of {@link mapLocalToWorld}: map a world point into the node's local frame. */
export function mapWorldToLocal(world: Point, node: NodeRecord): Point {
  const pivot = localPivot(node);
  const untranslated: Point = { x: world.x - node.bounds.x, y: world.y - node.bounds.y };
  const unrotated = unrotatePoint(untranslated, pivot, node.rotation);
  return unscalePoint(unrotated, pivot, node.scaleX, node.scaleY);
}

/**
 * Precise oriented/scaled-rectangle containment. Degenerates to an axis-aligned
 * Base_Bounds test when `rotation === 0` and `scaleX === scaleY === 1`.
 */
export function pointInTransformedRect(worldPoint: Point, node: NodeRecord): boolean {
  const local = mapWorldToLocal(worldPoint, node);
  return (
    local.x >= 0 &&
    local.x <= node.bounds.width &&
    local.y >= 0 &&
    local.y <= node.bounds.height
  );
}

/** The four visual corners of a node after rotate + scale (selection overlay, fast reject). */
export function getTransformedCorners(node: NodeRecord): readonly Point[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  const matrix = buildNodeTransformMatrix(node);
  const localCorners: readonly Point[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  return localCorners.map((corner) => applyMatrix(matrix, corner));
}
