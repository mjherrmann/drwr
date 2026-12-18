/**
 * Waypoint hit-testing and segment projection helpers (world space).
 *
 * `findNearestWaypoint` picks an existing waypoint handle under the pointer for
 * dragging; `nearestSegmentInsertion` projects a point onto the nearest connector
 * segment and returns the waypoint index to insert at (Requirement 8.1). Knots are
 * `[source, ...waypoints, target]`, so a hit on segment `i` inserts a new waypoint
 * at array index `i`.
 */

import { CONNECTOR_HANDLE_HIT_MIN_PX, type Point } from "@drwr/core";

/** Screen-px draw / base hit radius for waypoint handles (visual size). */
export const WAYPOINT_HANDLE_RADIUS = 8;

/** Screen-px hit radius for waypoint grabs (≥ touch minimum). */
export function waypointHitScreenRadius(): number {
  return Math.max(WAYPOINT_HANDLE_RADIUS, CONNECTOR_HANDLE_HIT_MIN_PX);
}

/** Distance from a connector path for path-drag insert (screen px; converted via zoom). */
export const WAYPOINT_INSERT_TOLERANCE = 8;

/** Min screen-pixel travel before a path press commits a knot insert. */
export const PATH_DRAG_INSERT_THRESHOLD = 4;

export interface WaypointHit {
  readonly index: number;
  readonly point: Point;
  readonly distance: number;
}

export interface SegmentInsertion {
  /** Waypoint array index the new point should be inserted at. */
  readonly index: number;
  /** The projected point on the segment. */
  readonly point: Point;
  readonly distance: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Nearest existing waypoint within `radius`, or `null` when none is in range. */
export function findNearestWaypoint(
  waypoints: readonly Point[],
  world: Point,
  radius: number = WAYPOINT_HANDLE_RADIUS,
): WaypointHit | null {
  let best: WaypointHit | null = null;
  for (let index = 0; index < waypoints.length; index += 1) {
    const point = waypoints[index]!;
    const dist = distance(world, point);
    if (dist > radius) continue;
    if (best === null || dist < best.distance) {
      best = { index, point, distance: dist };
    }
  }
  return best;
}

/** Orthogonally project `p` onto segment `[a, b]`, clamped to the segment. */
export function projectPointOntoSegment(
  p: Point,
  a: Point,
  b: Point,
): { readonly point: Point; readonly distance: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-12) {
    return { point: { ...a }, distance: distance(p, a) };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  const point: Point = { x: a.x + abx * t, y: a.y + aby * t };
  return { point, distance: distance(p, point) };
}

/**
 * Nearest connector segment to `world`, returning the waypoint index to insert
 * at and the projected point. `knots` is `[source, ...waypoints, target]`.
 * Returns `null` when the nearest segment is farther than `tolerance`.
 */
export function nearestSegmentInsertion(
  knots: readonly Point[],
  world: Point,
  tolerance: number = WAYPOINT_INSERT_TOLERANCE,
): SegmentInsertion | null {
  let best: SegmentInsertion | null = null;
  for (let i = 0; i < knots.length - 1; i += 1) {
    const projection = projectPointOntoSegment(world, knots[i]!, knots[i + 1]!);
    if (best === null || projection.distance < best.distance) {
      best = { index: i, point: projection.point, distance: projection.distance };
    }
  }
  if (best === null || best.distance > tolerance) return null;
  return best;
}

/** Screen-pixel distance between two container-local pointer positions. */
export function screenDragDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
