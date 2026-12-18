/**
 * Connector decoration geometry: endpoint arrow heads and label placement.
 *
 * Endpoint frames read the path's world-space samples, so an arrow head is always
 * aligned to the local path tangent — including when the attached node is rotated
 * and the port tangent turns with it (Property 7). Labels sit at the arc-length
 * midpoint of the sampled path (design "Connector labels").
 */

import {
  arrowHeadShape,
  type ArrowHeadKind,
  type ArrowHeadShape,
  type ConnectorRecord,
  type PathGeometry,
  type Point,
} from "@drwr/core";

/** Arrow length as a multiple of connector stroke width. */
const ARROW_LENGTH_PER_STROKE = 5;

/** Minimum arrow length when stroke is very thin. */
const ARROW_MIN_SIZE = 6;

/** Arrow-head length scaled proportionally with the connector stroke width. */
export function arrowSize(strokeWidth: number): number {
  if (strokeWidth <= 0) return 0;
  return Math.max(ARROW_MIN_SIZE, strokeWidth * ARROW_LENGTH_PER_STROKE);
}

export interface EndpointFrame {
  /** Endpoint position (arrow tip). */
  readonly tip: Point;
  /** Outward travel direction at the endpoint (from the path toward the tip). */
  readonly direction: Point;
}

function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** Source/target endpoint frames from a path's samples, or `null` when degenerate. */
export function pathEndpointFrames(points: readonly Point[]): {
  readonly start: EndpointFrame | null;
  readonly end: EndpointFrame | null;
} {
  if (points.length < 2) return { start: null, end: null };
  const first = points[0]!;
  const second = points[1]!;
  const last = points[points.length - 1]!;
  const penultimate = points[points.length - 2]!;
  return {
    start: { tip: first, direction: sub(first, second) },
    end: { tip: last, direction: sub(last, penultimate) },
  };
}

function arrowAtFrame(kind: ArrowHeadKind, frame: EndpointFrame, size: number): ArrowHeadShape {
  // Place the filled tip on the attachment so the head meets the perimeter; a round
  // stroke (see draw helpers) may extend half a stroke into the shape for AA sealing.
  return arrowHeadShape({ kind, tip: frame.tip, direction: frame.direction, size });
}

/** Arrow-head shapes for a connector's endpoints (absent kinds are omitted). */
export function connectorArrowShapes(
  connector: ConnectorRecord,
  path: PathGeometry,
  strokeWidth = connector.style.strokeWidth,
): { start?: ArrowHeadShape; end?: ArrowHeadShape } {
  const frames = pathEndpointFrames(path.points);
  const size = arrowSize(strokeWidth);
  const result: { start?: ArrowHeadShape; end?: ArrowHeadShape } = {};

  const startKind = connector.arrowStart ?? "none";
  if (startKind !== "none" && frames.start !== null) {
    result.start = arrowAtFrame(startKind, frames.start, size);
  }

  const endKind = connector.arrowEnd ?? "none";
  if (endKind !== "none" && frames.end !== null) {
    result.end = arrowAtFrame(endKind, frames.end, size);
  }

  return result;
}

export { labelAtPathMidpoint } from "@drwr/core";
