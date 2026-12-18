/**
 * Adapter-owned corner radius for shapes with corners (rectangle, square,
 * diamond, parallelogram, triangle, pentagon, hexagon, octagon). Stored by node id — not on NodeRecord / ShapeStyle.
 *
 * The stored value is a **world-space** radius: the visible distance along each
 * edge from the corner. Renderers convert to local rx/ry (or per-edge offsets)
 * so non-uniform scale keeps corners circular / edge-symmetric on screen.
 */

import type { NodeRecord } from "@drwr/core";

const cornerRadiusByNodeId = new Map<string, number>();

export function getCornerRadius(node: NodeRecord): number {
  const cached = cornerRadiusByNodeId.get(String(node.id));
  if (cached !== undefined) return cached;
  // Hydrate from node.data (CRDT-synced payload) on cache miss (remote peer).
  if (node.data !== undefined && typeof node.data.cornerRadius === "number") {
    const radius = node.data.cornerRadius;
    cornerRadiusByNodeId.set(String(node.id), radius);
    return radius;
  }
  return 0;
}

/** Alias kept for existing call sites. */
export const getRectangleCornerRadius = getCornerRadius;

export function setCornerRadius(nodeId: string, radius: number): void {
  if (radius <= 0) {
    cornerRadiusByNodeId.delete(nodeId);
  } else {
    cornerRadiusByNodeId.set(nodeId, radius);
  }
}

/** Restore adapter-owned corner radius after document deserialize. */
export function applyCornerRadiusPayload(
  node: NodeRecord,
  payload: Record<string, unknown> | null | undefined,
): void {
  // Remote/legacy nodes may omit payload entirely (lazy library open).
  const radius =
    payload !== null &&
    payload !== undefined &&
    typeof payload.cornerRadius === "number"
      ? payload.cornerRadius
      : 0;
  setCornerRadius(String(node.id), radius);
}

/** Alias kept for existing call sites. */
export const applyRectanglePayload = applyCornerRadiusPayload;

function absScale(node: NodeRecord): { readonly sx: number; readonly sy: number } {
  return {
    sx: Math.abs(node.scaleX) || 1,
    sy: Math.abs(node.scaleY) || 1,
  };
}

/** Max world-space corner radius for an AABB (half the shorter visual side). */
export function maxAabbWorldCornerRadius(node: NodeRecord): number {
  const { sx, sy } = absScale(node);
  return Math.min(node.bounds.width * sx, node.bounds.height * sy) / 2;
}

/**
 * Stored radius clamped to the shape’s visual limits (world units).
 */
export function effectiveWorldCornerRadius(node: NodeRecord): number {
  const requested = getCornerRadius(node);
  if (requested <= 0) return 0;
  return Math.min(requested, maxAabbWorldCornerRadius(node));
}

/**
 * Local-space elliptical radii that render as a circular world-space corner
 * after the node’s scale transform.
 */
export function localAabbCornerRadii(node: NodeRecord): {
  readonly rx: number;
  readonly ry: number;
} {
  const worldR = effectiveWorldCornerRadius(node);
  if (worldR <= 0) return { rx: 0, ry: 0 };
  const { sx, sy } = absScale(node);
  return { rx: worldR / sx, ry: worldR / sy };
}

/** Canvas path for an elliptical rounded rect in local 0..w × 0..h space. */
export function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rx: number,
  ry: number,
): void {
  const xRad = Math.min(Math.max(0, rx), width / 2);
  const yRad = Math.min(Math.max(0, ry), height / 2);
  ctx.beginPath();
  if (xRad === 0 && yRad === 0) {
    ctx.rect(0, 0, width, height);
    return;
  }
  ctx.moveTo(xRad, 0);
  ctx.lineTo(width - xRad, 0);
  ctx.ellipse(width - xRad, yRad, xRad, yRad, 0, -Math.PI / 2, 0);
  ctx.lineTo(width, height - yRad);
  ctx.ellipse(width - xRad, height - yRad, xRad, yRad, 0, 0, Math.PI / 2);
  ctx.lineTo(xRad, height);
  ctx.ellipse(xRad, height - yRad, xRad, yRad, 0, Math.PI / 2, Math.PI);
  ctx.lineTo(0, yRad);
  ctx.ellipse(xRad, yRad, xRad, yRad, 0, Math.PI, (3 * Math.PI) / 2);
  ctx.closePath();
}

/** Begin a rounded AABB path; uses `roundRect` when available. */
export function beginRoundedAabbPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rx: number,
  ry: number,
): void {
  const xRad = Math.min(Math.max(0, rx), width / 2);
  const yRad = Math.min(Math.max(0, ry), height / 2);
  if ((xRad > 0 || yRad > 0) && typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, { x: xRad, y: yRad });
  } else {
    drawRoundRectPath(ctx, width, height, xRad, yRad);
  }
}

/** Append cornerRadius to a JSON payload when > 0. */
export function withCornerRadiusPayload(
  node: NodeRecord,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const radius = getCornerRadius(node);
  if (radius > 0) payload.cornerRadius = radius;
  return payload;
}
