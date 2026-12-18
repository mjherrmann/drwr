/**
 * Detect proper connector–connector crossings on polyline path samples.
 *
 * Vertex exclusion applies only to **structural** vertices (path endpoints and
 * sharp elbows), not every dense sample point on a bezier polyline — otherwise
 * jump/gap decorations vanish on curved connectors.
 */

import { segmentIntersection } from "@drwr/core";
import type { ConnectorId, Point } from "@drwr/core";

export interface CrossingEvent {
  readonly lowerId: ConnectorId;
  readonly upperId: ConnectorId;
  readonly point: Point;
  /** Arc-length along lower path to the crossing. */
  readonly lowerS: number;
  /** Arc-length along upper path to the crossing. */
  readonly upperS: number;
}

export interface DetectProperCrossingsOptions {
  /** Minimum along-path distance from a structural vertex that still allows decoration. */
  readonly vertexExclusion: number;
}

/** Interior turn larger than this (radians) counts as an elbow, not a sample knot. */
const ELBOW_TURN_MIN_RAD = Math.PI / 9; // 20°

function segmentLength(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

/** Cumulative arc lengths at each polyline sample (length `points.length`, last = total). */
function vertexArcLengths(points: readonly Point[]): number[] {
  const lengths: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1]! + segmentLength(points[i - 1]!, points[i]!));
  }
  return lengths;
}

/**
 * Arc-lengths of path endpoints plus interior elbows (significant turn angle).
 * Dense bezier samples with near-collinear neighbours are omitted.
 */
export function structuralVertexArcLengths(points: readonly Point[]): number[] {
  const lengths = vertexArcLengths(points);
  if (points.length < 2) return lengths;

  const structural: number[] = [lengths[0]!];
  const cosMin = Math.cos(ELBOW_TURN_MIN_RAD);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const bcx = c.x - b.x;
    const bcy = c.y - b.y;
    const abLen = Math.hypot(abx, aby);
    const bcLen = Math.hypot(bcx, bcy);
    if (abLen < 1e-12 || bcLen < 1e-12) continue;
    const cos = (abx * bcx + aby * bcy) / (abLen * bcLen);
    if (cos < cosMin) structural.push(lengths[i]!);
  }
  structural.push(lengths[lengths.length - 1]!);
  return structural;
}

function distToNearestVertex(s: number, vertexLengths: readonly number[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const v of vertexLengths) {
    const d = Math.abs(s - v);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Find proper crossings between connector polylines.
 * Callers must pass connectors in ascending paint order: earlier = lower
 * (underneath), later = upper (on top). Prefer sorting by `zIndex` then
 * document insertion index (see `prepareConnectorCrossings`).
 */
export function detectProperCrossings(
  connectors: readonly { id: ConnectorId; points: readonly Point[] }[],
  options: DetectProperCrossingsOptions,
): readonly CrossingEvent[] {
  const { vertexExclusion } = options;
  const events: CrossingEvent[] = [];

  for (let i = 0; i < connectors.length; i++) {
    const lower = connectors[i]!;
    if (lower.points.length < 2) continue;
    const lowerLens = vertexArcLengths(lower.points);
    const lowerStructural = structuralVertexArcLengths(lower.points);

    for (let j = i + 1; j < connectors.length; j++) {
      const upper = connectors[j]!;
      if (upper.points.length < 2) continue;
      const upperLens = vertexArcLengths(upper.points);
      const upperStructural = structuralVertexArcLengths(upper.points);

      for (let li = 0; li < lower.points.length - 1; li++) {
        const la = lower.points[li]!;
        const lb = lower.points[li + 1]!;
        for (let ui = 0; ui < upper.points.length - 1; ui++) {
          const ua = upper.points[ui]!;
          const ub = upper.points[ui + 1]!;
          const hit = segmentIntersection(la, lb, ua, ub);
          if (hit.kind !== "proper") continue;

          const lowerS = lowerLens[li]! + hit.t * segmentLength(la, lb);
          const upperS = upperLens[ui]! + hit.u * segmentLength(ua, ub);

          if (distToNearestVertex(lowerS, lowerStructural) < vertexExclusion) continue;
          if (distToNearestVertex(upperS, upperStructural) < vertexExclusion) continue;

          events.push({
            lowerId: lower.id,
            upperId: upper.id,
            point: hit.point,
            lowerS,
            upperS,
          });
        }
      }
    }
  }

  return events;
}
