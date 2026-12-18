/**
 * Resize preview geometry — pure functions for anchored resize from a fixed
 * start snapshot and cursor world position (shape-transform-refinements).
 */

import { MAX_NODE_SCALE, MIN_NODE_SCALE } from "../config";
import type { NodeRecord, Point, Rect, ScaleAxis } from "../types";
import { rotatePoint, unrotatePoint } from "./rotation";
import { mapLocalToWorld, scalePoint } from "./transform";

export type ResizeHandleId = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface ResizeStartSnapshot {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly bounds: Rect;
  readonly rotation: number;
  readonly axis: ScaleAxis;
  readonly handleLocal: Point;
  readonly anchorLocal: Point;
  readonly anchorWorld: Point;
}

export interface ResizePreviewPose {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly boundsX: number;
  readonly boundsY: number;
}

/** Options for {@link computeResizePreview}. */
export interface ResizePreviewOptions {
  /** When true, keep the gesture-start scaleX:scaleY ratio (Shift+resize). */
  readonly lockAspectRatio?: boolean;
}

const TEMPLATE_SPAN_EPSILON = 0.001;

function handleGeometry(
  width: number,
  height: number,
  handleId: ResizeHandleId,
): { readonly handleLocal: Point; readonly anchorLocal: Point; readonly axis: ScaleAxis } {
  const w = width;
  const h = height;
  switch (handleId) {
    case "e":
      return { handleLocal: { x: w, y: h / 2 }, anchorLocal: { x: 0, y: h / 2 }, axis: "x" };
    case "w":
      return { handleLocal: { x: 0, y: h / 2 }, anchorLocal: { x: w, y: h / 2 }, axis: "x" };
    case "n":
      return { handleLocal: { x: w / 2, y: 0 }, anchorLocal: { x: w / 2, y: h }, axis: "y" };
    case "s":
      return { handleLocal: { x: w / 2, y: h }, anchorLocal: { x: w / 2, y: 0 }, axis: "y" };
    case "ne":
      return { handleLocal: { x: w, y: 0 }, anchorLocal: { x: 0, y: h }, axis: "both" };
    case "nw":
      return { handleLocal: { x: 0, y: 0 }, anchorLocal: { x: w, y: h }, axis: "both" };
    case "se":
      return { handleLocal: { x: w, y: h }, anchorLocal: { x: 0, y: 0 }, axis: "both" };
    case "sw":
      return { handleLocal: { x: 0, y: h }, anchorLocal: { x: w, y: 0 }, axis: "both" };
  }
}

function clampScale(value: number): number {
  return Math.min(MAX_NODE_SCALE, Math.max(MIN_NODE_SCALE, value));
}

function scaleFromDelta(deltaComponent: number, templateComponent: number, fallback: number): number {
  if (Math.abs(templateComponent) < TEMPLATE_SPAN_EPSILON) return fallback;
  return clampScale(Math.abs(deltaComponent) / Math.abs(templateComponent));
}

/** Apply a uniform scale ratio while clamping both axes together so aspect holds. */
function applyUniformScaleRatio(
  snapshot: ResizeStartSnapshot,
  ratio: number,
): { readonly scaleX: number; readonly scaleY: number } {
  const minRatio = Math.max(MIN_NODE_SCALE / snapshot.scaleX, MIN_NODE_SCALE / snapshot.scaleY);
  const maxRatio = Math.min(MAX_NODE_SCALE / snapshot.scaleX, MAX_NODE_SCALE / snapshot.scaleY);
  const clamped = Math.min(maxRatio, Math.max(minRatio, ratio));
  return {
    scaleX: snapshot.scaleX * clamped,
    scaleY: snapshot.scaleY * clamped,
  };
}

function poseFromScales(
  snapshot: ResizeStartSnapshot,
  scaleX: number,
  scaleY: number,
): ResizePreviewPose {
  const pivot = { x: snapshot.bounds.width / 2, y: snapshot.bounds.height / 2 };
  const scaledAnchor = scalePoint(snapshot.anchorLocal, pivot, scaleX, scaleY);
  const rotatedAnchor = rotatePoint(scaledAnchor, pivot, snapshot.rotation);
  return {
    scaleX,
    scaleY,
    boundsX: snapshot.anchorWorld.x - rotatedAnchor.x,
    boundsY: snapshot.anchorWorld.y - rotatedAnchor.y,
  };
}

/**
 * Resolve scales that preserve the start aspect ratio.
 * Edge handles drive from the active axis; corners pick the uniform ratio
 * whose handle lands closer to the cursor.
 */
function resolveAspectLockedScales(
  snapshot: ResizeStartSnapshot,
  unconstrainedScaleX: number,
  unconstrainedScaleY: number,
  cursorWorld: Point,
): { readonly scaleX: number; readonly scaleY: number } {
  if (snapshot.axis === "x") {
    return applyUniformScaleRatio(snapshot, unconstrainedScaleX / snapshot.scaleX);
  }
  if (snapshot.axis === "y") {
    return applyUniformScaleRatio(snapshot, unconstrainedScaleY / snapshot.scaleY);
  }

  const fromX = applyUniformScaleRatio(snapshot, unconstrainedScaleX / snapshot.scaleX);
  const fromY = applyUniformScaleRatio(snapshot, unconstrainedScaleY / snapshot.scaleY);
  const handleFromX = mapLocalToWorldWithPose(
    snapshot.handleLocal,
    snapshot,
    poseFromScales(snapshot, fromX.scaleX, fromX.scaleY),
  );
  const handleFromY = mapLocalToWorldWithPose(
    snapshot.handleLocal,
    snapshot,
    poseFromScales(snapshot, fromY.scaleX, fromY.scaleY),
  );
  const distX = Math.hypot(handleFromX.x - cursorWorld.x, handleFromX.y - cursorWorld.y);
  const distY = Math.hypot(handleFromY.x - cursorWorld.x, handleFromY.y - cursorWorld.y);
  return distX <= distY ? fromX : fromY;
}

/** Capture immutable resize gesture state at pointer-down. */
export function buildResizeStartSnapshot(
  node: NodeRecord,
  handleId: ResizeHandleId,
): ResizeStartSnapshot {
  const { width, height } = node.bounds;
  const { handleLocal, anchorLocal, axis } = handleGeometry(width, height, handleId);
  return {
    scaleX: node.scaleX,
    scaleY: node.scaleY,
    bounds: { ...node.bounds },
    rotation: node.rotation,
    axis,
    handleLocal,
    anchorLocal,
    anchorWorld: mapLocalToWorld(anchorLocal, node),
  };
}

/**
 * Compute preview scale and bounds origin from a fixed snapshot and cursor.
 * Never reads a live/previewed node pose.
 */
export function computeResizePreview(
  snapshot: ResizeStartSnapshot,
  cursorWorld: Point,
  options: ResizePreviewOptions = {},
): ResizePreviewPose {
  const deltaWorld: Point = {
    x: cursorWorld.x - snapshot.anchorWorld.x,
    y: cursorWorld.y - snapshot.anchorWorld.y,
  };
  const deltaRot = unrotatePoint(deltaWorld, { x: 0, y: 0 }, snapshot.rotation);

  const templateDelta: Point = {
    x: snapshot.handleLocal.x - snapshot.anchorLocal.x,
    y: snapshot.handleLocal.y - snapshot.anchorLocal.y,
  };

  let newScaleX = snapshot.scaleX;
  let newScaleY = snapshot.scaleY;

  if (snapshot.axis === "x" || snapshot.axis === "both") {
    newScaleX = scaleFromDelta(deltaRot.x, templateDelta.x, snapshot.scaleX);
  }
  if (snapshot.axis === "y" || snapshot.axis === "both") {
    newScaleY = scaleFromDelta(deltaRot.y, templateDelta.y, snapshot.scaleY);
  }

  if (options.lockAspectRatio) {
    ({ scaleX: newScaleX, scaleY: newScaleY } = resolveAspectLockedScales(
      snapshot,
      newScaleX,
      newScaleY,
      cursorWorld,
    ));
  }

  return poseFromScales(snapshot, newScaleX, newScaleY);
}

/** Map a template-local point to world space using a preview pose. */
export function mapLocalToWorldWithPose(
  local: Point,
  snapshot: ResizeStartSnapshot,
  pose: ResizePreviewPose,
): Point {
  const pivot = { x: snapshot.bounds.width / 2, y: snapshot.bounds.height / 2 };
  const scaled = scalePoint(local, pivot, pose.scaleX, pose.scaleY);
  const rotated = rotatePoint(scaled, pivot, snapshot.rotation);
  return { x: rotated.x + pose.boundsX, y: rotated.y + pose.boundsY };
}
