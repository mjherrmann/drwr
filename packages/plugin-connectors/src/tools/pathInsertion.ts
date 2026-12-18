/**
 * Path-aware connector insertion — projects pointer hits onto the rendered
 * connector path (bezier samples, orthogonal elbows, or straight segments).
 *
 * Waypoint insert uses the same geometry as {@link DefaultHitTester}, not the
 * straight chord through knot points (which misses bezier curves).
 */

import {
  buildRoutingContext,
  type ConnectorRecord,
  type Point,
  type RoutingContext,
  type ToolContext,
} from "@drwr/core";

import { defaultConnectorType } from "../connectorType";
import {
  buildCubicSegments,
  connectorKnots,
  expandOrthogonal,
  resolveConnectorTangents,
  sampleBezierChain,
} from "../routing";
import {
  nearestSegmentInsertion,
  projectPointOntoSegment,
  type SegmentInsertion,
  WAYPOINT_INSERT_TOLERANCE,
} from "./waypointGeometry";

/** World-space distance from `world` to knot span `spanIndex` along the routed path. */
export function distanceToKnotSpan(
  routingCtx: RoutingContext,
  spanIndex: number,
  world: Point,
): number {
  const knots = connectorKnots(routingCtx);
  if (spanIndex < 0 || spanIndex >= knots.length - 1) return Infinity;

  switch (routingCtx.connector.routing) {
    case "bezier": {
      const tangents = resolveConnectorTangents(routingCtx);
      const segments = buildCubicSegments(knots, tangents);
      const seg = segments[spanIndex];
      if (seg === undefined) return Infinity;
      const samples = sampleBezierChain([seg]);
      return nearestSegmentInsertion(samples, world, Infinity)?.distance ?? Infinity;
    }
    case "orthogonal": {
      const spanPoints = expandOrthogonal([knots[spanIndex]!, knots[spanIndex + 1]!]);
      return nearestSegmentInsertion(spanPoints, world, Infinity)?.distance ?? Infinity;
    }
    case "straight":
    default:
      return projectPointOntoSegment(world, knots[spanIndex]!, knots[spanIndex + 1]!).distance;
  }
}

/** Knot span (`waypoints` insert index) whose routed geometry is nearest to `world`. */
export function knotSpanIndexNearest(routingCtx: RoutingContext, world: Point): number {
  const knots = connectorKnots(routingCtx);
  let bestIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < knots.length - 1; i += 1) {
    const dist = distanceToKnotSpan(routingCtx, i, world);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** Project `world` onto the routed geometry of knot span `spanIndex`. */
export function projectOntoKnotSpan(
  routingCtx: RoutingContext,
  spanIndex: number,
  world: Point,
): Point {
  const knots = connectorKnots(routingCtx);
  const a = knots[spanIndex];
  const b = knots[spanIndex + 1];
  if (a === undefined || b === undefined) return world;

  switch (routingCtx.connector.routing) {
    case "bezier": {
      const tangents = resolveConnectorTangents(routingCtx);
      const segments = buildCubicSegments(knots, tangents);
      const seg = segments[spanIndex];
      if (seg === undefined) return projectPointOntoSegment(world, a, b).point;
      const samples = sampleBezierChain([seg]);
      return nearestSegmentInsertion(samples, world, Infinity)?.point ?? projectPointOntoSegment(world, a, b).point;
    }
    case "orthogonal": {
      const spanPoints = expandOrthogonal([a, b]);
      return nearestSegmentInsertion(spanPoints, world, Infinity)?.point ?? projectPointOntoSegment(world, a, b).point;
    }
    case "straight":
    default:
      return projectPointOntoSegment(world, a, b).point;
  }
}

/**
 * Nearest waypoint insertion on the rendered connector path.
 * `index` is the `waypoints` array index; `point` lies on the routed geometry.
 */
export function nearestConnectorPathInsertion(
  ctx: ToolContext,
  connector: ConnectorRecord,
  world: Point,
  tolerance: number = WAYPOINT_INSERT_TOLERANCE,
): SegmentInsertion | null {
  const routingCtx = buildRoutingContext(
    ctx.engine.documentStore.getDocument(),
    ctx.engine.pluginHost.nodeRegistry,
    connector,
  );
  if (routingCtx === null) return null;

  const path = defaultConnectorType.computePath(routingCtx);
  const onPath = nearestSegmentInsertion(path.points, world, tolerance);
  if (onPath === null) return null;

  const spanIndex = knotSpanIndexNearest(routingCtx, world);
  const point = projectOntoKnotSpan(routingCtx, spanIndex, world);
  return { index: spanIndex, point, distance: onPath.distance };
}
