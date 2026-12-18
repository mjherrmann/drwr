/**
 * Routing engine dispatch.
 *
 * `computeConnectorPath` selects a router from the connector's `routing` mode.
 * Routers are implemented in the spec's order: straight → bezier → orthogonal.
 */

import type { RoutingContext } from "@drwr/core";

import { bezierPath } from "./bezier";
import { orthogonalPath } from "./orthogonal";
import type { ConnectorPathGeometry } from "./pathGeometry";
import { straightPath } from "./straight";

export function computeConnectorPath(ctx: RoutingContext): ConnectorPathGeometry {
  switch (ctx.connector.routing) {
    case "bezier":
      return bezierPath(ctx);
    case "orthogonal":
      return orthogonalPath(ctx);
    case "straight":
    default:
      return straightPath(ctx);
  }
}

export { straightPath, connectorKnots } from "./straight";
export { bezierPath, buildCubicSegments, sampleBezierChain } from "./bezier";
export {
  orthogonalPath,
  expandOrthogonal,
  expandSegment,
  expandSegmentCandidates,
  mergeCollinear,
  computeExitStubEnd,
  joiningAxis,
  paramToNextGridLine,
  paramToSpecificGridLine,
  polylineHasProperSelfIntersection,
  middleChainCrossesObstacles,
  segmentCutsThroughRect,
  inflateRect,
} from "./orthogonal";
export type { AxisAligned, ExitStub } from "./orthogonal";
export { resolveConnectorTangents, resolvePortOutwardTangents } from "./tangents";
export type { EndpointTangents } from "./tangents";
export {
  polylineToSvgPath,
  cubicSegmentsToSvgPath,
} from "./pathGeometry";
export type { ConnectorPathGeometry, CubicSegment } from "./pathGeometry";
export * from "./vectors";
