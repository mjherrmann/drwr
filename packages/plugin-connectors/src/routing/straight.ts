/**
 * Straight routing — a polyline through source, waypoints, and target.
 *
 * Implemented first per the spec's routing order (straight → bezier →
 * orthogonal). The polyline vertices are exposed as `points`; the Hit_Tester
 * re-samples between them with its own tolerance.
 */

import type { Point, RoutingContext } from "@drwr/core";

import { type ConnectorPathGeometry, polylineToSvgPath } from "./pathGeometry";

/** Ordered knots of a connector: source, its waypoints, then target. */
export function connectorKnots(ctx: RoutingContext): readonly Point[] {
  return [ctx.sourcePoint, ...ctx.connector.waypoints, ctx.targetPoint];
}

export function straightPath(ctx: RoutingContext): ConnectorPathGeometry {
  const points = connectorKnots(ctx);
  return {
    kind: "polyline",
    points,
    svgPath: polylineToSvgPath(points),
  };
}
