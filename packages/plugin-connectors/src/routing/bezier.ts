/**
 * Bezier routing — a chain of cubic segments between consecutive knots.
 *
 * Control points at the source and target are offset along the port tangents so
 * the curve leaves and enters along the port normals (and therefore rotates with
 * the attached nodes). Interior waypoint knots use a Catmull-Rom-style tangent
 * derived from their neighbours for a smooth path.
 */

import type { Point, RoutingContext } from "@drwr/core";

import {
  type ConnectorPathGeometry,
  type CubicSegment,
  cubicSegmentsToSvgPath,
} from "./pathGeometry";
import { connectorKnots } from "./straight";
import { type EndpointTangents, resolveConnectorTangents } from "./tangents";
import { add, length, normalize, scale, subtract } from "./vectors";

/** Fraction of a segment's length used as the control-point handle distance. */
const CONTROL_HANDLE_RATIO = 0.4;

/** Number of samples emitted per cubic segment (excluding the shared knot). */
const SAMPLES_PER_SEGMENT = 16;

/**
 * Build the cubic segments for `knots`, using the outward `source`/`target`
 * tangents at the two endpoints and neighbour-derived tangents at interior knots.
 */
export function buildCubicSegments(
  knots: readonly Point[],
  tangents: EndpointTangents,
): readonly CubicSegment[] {
  const n = knots.length;
  if (n < 2) return [];

  // Direction of travel through each knot (unit vectors along the path).
  const travel: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      travel.push(normalize(tangents.source, { x: 1, y: 0 }));
    } else if (i === n - 1) {
      // target tangent points outward; travel into the knot is its negation.
      travel.push(normalize(scale(tangents.target, -1), { x: 1, y: 0 }));
    } else {
      travel.push(normalize(subtract(knots[i + 1]!, knots[i - 1]!), { x: 1, y: 0 }));
    }
  }

  const segments: CubicSegment[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = knots[i]!;
    const p1 = knots[i + 1]!;
    const handle = length(subtract(p1, p0)) * CONTROL_HANDLE_RATIO;
    const c1 = add(p0, scale(travel[i]!, handle));
    const c2 = subtract(p1, scale(travel[i + 1]!, handle));
    segments.push({ p0, c1, c2, p1 });
  }
  return segments;
}

function cubicAt(seg: CubicSegment, t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * seg.p0.x + b * seg.c1.x + c * seg.c2.x + d * seg.p1.x,
    y: a * seg.p0.y + b * seg.c1.y + c * seg.c2.y + d * seg.p1.y,
  };
}

/** Sample a chain of cubic segments into a world-space polyline for hit testing. */
export function sampleBezierChain(
  segments: readonly CubicSegment[],
  samplesPerSegment: number = SAMPLES_PER_SEGMENT,
): readonly Point[] {
  if (segments.length === 0) return [];
  const samples: Point[] = [segments[0]!.p0];
  for (const seg of segments) {
    for (let step = 1; step <= samplesPerSegment; step += 1) {
      samples.push(cubicAt(seg, step / samplesPerSegment));
    }
  }
  return samples;
}

export function bezierPath(ctx: RoutingContext): ConnectorPathGeometry {
  const knots = connectorKnots(ctx);
  const tangents = resolveConnectorTangents(ctx);
  const segments = buildCubicSegments(knots, tangents);
  return {
    kind: "bezier",
    segments,
    points: sampleBezierChain(segments),
    svgPath: cubicSegmentsToSvgPath(segments),
  };
}
