/**
 * Connector path geometry produced by the routing engines.
 *
 * The platform `PathGeometry` contract is `{ svgPath, points }` where `points`
 * are the world-space samples the Hit_Tester walks. Connectors additionally carry
 * a `kind` discriminator (and cubic `segments` for bezier) so the canvas renderer
 * can draw true curves rather than the sampled polyline. Consumers that only see
 * the platform type still get a valid `svgPath` + `points`.
 */

import type { PathGeometry, Point } from "@drwr/core";

/** A single cubic bezier segment `p0 → p1` with control points `c1`, `c2`. */
export interface CubicSegment {
  readonly p0: Point;
  readonly c1: Point;
  readonly c2: Point;
  readonly p1: Point;
}

/** Platform `PathGeometry` extended with a routing discriminator and segments. */
export interface ConnectorPathGeometry extends PathGeometry {
  readonly kind: "polyline" | "bezier";
  /** Present only when `kind === "bezier"`. */
  readonly segments?: readonly CubicSegment[];
}

function fmt(n: number): string {
  // Trim to a stable, compact decimal representation for SVG path data.
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, "");
}

/** `M`/`L` path data for a polyline through `points`. */
export function polylineToSvgPath(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  const head = `M ${fmt(first!.x)} ${fmt(first!.y)}`;
  const tail = rest.map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`).join(" ");
  return tail.length > 0 ? `${head} ${tail}` : head;
}

/** `M`/`C` path data for a chain of cubic segments. */
export function cubicSegmentsToSvgPath(segments: readonly CubicSegment[]): string {
  if (segments.length === 0) return "";
  const start = segments[0]!.p0;
  const head = `M ${fmt(start.x)} ${fmt(start.y)}`;
  const curves = segments
    .map(
      (s) =>
        `C ${fmt(s.c1.x)} ${fmt(s.c1.y)} ${fmt(s.c2.x)} ${fmt(s.c2.y)} ${fmt(s.p1.x)} ${fmt(s.p1.y)}`,
    )
    .join(" ");
  return `${head} ${curves}`;
}
