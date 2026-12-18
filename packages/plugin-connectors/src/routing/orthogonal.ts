/**
 * Orthogonal routing — a Manhattan path whose segments are all axis-aligned,
 * with optional exit/entry stubs along outward port tangents.
 *
 * When both endpoints have resolvable port normals, the path is:
 *   sourcePoint → sourceStubEnd → …expandOrthogonal(waypoints)… → targetStubEnd → targetPoint
 *
 * Each stub travels perpendicular to the perimeter for at least one document
 * grid unit, then stops at the nearest horizontal or vertical grid line along
 * that ray. Manhattan expansion minimises turns: prefer a single L-bend
 * (leave/arrive axes guide which L), then a mid-channel Z through the span
 * midpoint when an L would cut a shape or self-cross, then exterior detours
 * (shortest first). Author waypoints are turn controls — each span expands
 * toward the next knot greedily so later destination constraints do not
 * rewrite earlier spans. Candidates that cut any diagram node's AABB
 * (excluding stub legs) are rejected. Collinear vertices are merged except
 * author waypoints.
 */

import {
  computeTransformOverlayRect,
  type Point,
  type Rect,
  type RoutingContext,
  segmentIntersection,
} from "@drwr/core";

import { type ConnectorPathGeometry, polylineToSvgPath } from "./pathGeometry";
import { resolvePortOutwardTangents } from "./tangents";
import { length, normalize } from "./vectors";

const EPSILON = 1e-6;

/** Axis of an axis-aligned segment or grid line. */
export type AxisAligned = "horizontal" | "vertical";

/** Ephemeral exit/entry stub derived at route time. */
export interface ExitStub {
  readonly end: Point;
  /**
   * Grid line the stub landed on — preferred first travel axis when leaving
   * the stub (overridden when that choice would self-intersect).
   */
  readonly follow: AxisAligned;
}

function opposite(axis: AxisAligned): AxisAligned {
  return axis === "horizontal" ? "vertical" : "horizontal";
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** Inflate a node AABB so mid-channels on the border still count as blocked. */
export function inflateRect(rect: Rect, pad: number): Rect {
  if (pad <= 0) return rect;
  return {
    x: rect.x - pad,
    y: rect.y - pad,
    width: rect.width + 2 * pad,
    height: rect.height + 2 * pad,
  };
}

function pointStrictlyInRect(point: Point, rect: Rect): boolean {
  return (
    point.x > rect.x + EPSILON &&
    point.x < rect.x + rect.width - EPSILON &&
    point.y > rect.y + EPSILON &&
    point.y < rect.y + rect.height - EPSILON
  );
}

/**
 * True when the open segment cuts through the rect interior. Stub ends on
 * non-rectilinear shapes may lie inside the visual AABB without meaning the
 * Manhattan run crosses the node; those endpoints alone do not fail.
 */
export function segmentCutsThroughRect(a: Point, b: Point, rect: Rect): boolean {
  for (const t of [0.25, 0.5, 0.75] as const) {
    const sample = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
    if (pointStrictlyInRect(sample, rect)) return true;
  }
  return false;
}

/**
 * True when any segment of the Manhattan middle chain (stub-end → stub-end)
 * cuts through a node obstacle. Stub legs themselves are not checked.
 */
export function middleChainCrossesObstacles(
  middle: readonly Point[],
  obstacles: readonly Rect[],
): boolean {
  if (obstacles.length === 0 || middle.length < 2) return false;
  for (let i = 0; i < middle.length - 1; i += 1) {
    const a = middle[i]!;
    const b = middle[i + 1]!;
    for (const obstacle of obstacles) {
      if (segmentCutsThroughRect(a, b, obstacle)) return true;
    }
  }
  return false;
}

/** Padded visual AABBs for every node — connectors must clear peers, not only ends. */
function documentObstacles(ctx: RoutingContext, pad: number): readonly Rect[] {
  return ctx.document.nodes.map((node) =>
    inflateRect(computeTransformOverlayRect(node), pad),
  );
}

/** True when any non-adjacent pair of segments has a proper (transverse) intersection. */
export function polylineHasProperSelfIntersection(
  points: readonly Point[],
): boolean {
  if (points.length < 4) return false;
  const segCount = points.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    for (let j = i + 2; j < segCount; j += 1) {
      // Skip pairs that share a vertex only when they are consecutive in the
      // closed sense — open polylines: segment i and i+1 share a vertex and
      // are already excluded by j >= i+2. Segment 0 and last may share nothing.
      if (j === i + 1) continue;
      const c = points[j]!;
      const d = points[j + 1]!;
      if (segmentIntersection(a, b, c, d).kind === "proper") return true;
    }
  }
  return false;
}

function lShape(from: Point, to: Point, first: AxisAligned): readonly Point[] {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  if (dx <= EPSILON || dy <= EPSILON) return [from, to];
  const mid =
    first === "horizontal"
      ? { x: to.x, y: from.y }
      : { x: from.x, y: to.y };
  return [from, mid, to];
}

function zShape(from: Point, to: Point, first: AxisAligned): readonly Point[] {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  if (dx <= EPSILON || dy <= EPSILON) return [from, to];
  if (first === "horizontal") {
    const midX = normalizeZero((from.x + to.x) / 2);
    return [from, { x: midX, y: from.y }, { x: midX, y: to.y }, to];
  }
  const midY = normalizeZero((from.y + to.y) / 2);
  return [from, { x: from.x, y: midY }, { x: to.x, y: midY }, to];
}

function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/**
 * Candidate Manhattan routes from `from` to `to`, ordered for fewest turns
 * then midpoint aesthetics:
 * 1. L preferring leaveAlong / arrive-derived (one elbow — waypoints become
 *    the turn by aligning with that knot)
 * 2. Alternate L
 * 3. Mid-Z on the dominant gap axis (turns near mid-X / mid-Y)
 * 4. Alternate mid-Z
 * 5. Exterior Z detours — shortest first; modest graduated pads; tie-break
 *    toward the destination
 */
export function expandSegmentCandidates(
  from: Point,
  to: Point,
  leaveAlong?: AxisAligned,
  arriveAlong?: AxisAligned,
): readonly (readonly Point[])[] {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  if (dx <= EPSILON || dy <= EPSILON) return [[from, to]];

  // Horizontal-first Z ⇒ vertical channel at midX (best when |dy| dominates).
  // Vertical-first Z ⇒ horizontal channel at midY (best when |dx| dominates).
  const aestheticZ: AxisAligned = dy >= dx ? "horizontal" : "vertical";
  const preferredL =
    leaveAlong ??
    (arriveAlong !== undefined ? opposite(arriveAlong) : aestheticZ);
  const alternateL = opposite(preferredL);

  const minX = Math.min(from.x, to.x);
  const maxX = Math.max(from.x, to.x);
  const minY = Math.min(from.y, to.y);
  const maxY = Math.max(from.y, to.y);

  const exteriorZ = (
    first: AxisAligned,
    channel: number,
  ): readonly Point[] => {
    if (first === "horizontal") {
      return [
        from,
        { x: channel, y: from.y },
        { x: channel, y: to.y },
        to,
      ];
    }
    return [
      from,
      { x: from.x, y: channel },
      { x: to.x, y: channel },
      to,
    ];
  };

  // Modest pads first; only stretch farther when nearer channels are blocked
  // by document node obstacles. Never scale pad with span length (that swung
  // stacked connectors across the canvas).
  const exteriors: (readonly Point[])[] = [];
  for (const pad of [32, 64, 128, 256] as const) {
    exteriors.push(
      exteriorZ("horizontal", minX - pad),
      exteriorZ("horizontal", maxX + pad),
      exteriorZ("vertical", minY - pad),
      exteriorZ("vertical", maxY + pad),
    );
  }
  exteriors.sort((a, b) => {
    const lengthDelta = polylineLength(a) - polylineLength(b);
    if (Math.abs(lengthDelta) > EPSILON) return lengthDelta;
    const channelA = a[1]!;
    const channelB = b[1]!;
    const score = (p: Point): number => -Math.hypot(p.x - to.x, p.y - to.y);
    return score(channelB) - score(channelA);
  });

  return [
    lShape(from, to, preferredL),
    lShape(from, to, alternateL),
    zShape(from, to, aestheticZ),
    zShape(from, to, opposite(aestheticZ)),
    ...exteriors,
  ];
}

/**
 * Axis-aligned path from `from` to `to`. Prefer a single L-bend; mid-Z is
 * only the default expandSegment pick when candidates[0] is that L.
 */
export function expandSegment(
  from: Point,
  to: Point,
  leaveAlong?: AxisAligned,
  arriveAlong?: AxisAligned,
): readonly Point[] {
  return expandSegmentCandidates(from, to, leaveAlong, arriveAlong)[0]!;
}

/** Expand `knots` into an axis-aligned polyline, inserting elbows as needed. */
export function expandOrthogonal(
  knots: readonly Point[],
  options?: {
    /** Travel this axis first when leaving `knots[0]` on a diagonal. */
    leaveAlong?: AxisAligned;
    /** Travel this axis last when arriving at the final knot on a diagonal. */
    arriveAlong?: AxisAligned;
  },
): readonly Point[] {
  if (knots.length < 2) return [...knots];

  const out: Point[] = [knots[0]!];
  for (let i = 1; i < knots.length; i += 1) {
    const prev = out[out.length - 1]!;
    const cur = knots[i]!;
    const isFirst = i === 1;
    const isLast = i === knots.length - 1;
    const segment = expandSegment(
      prev,
      cur,
      isFirst ? options?.leaveAlong : undefined,
      isLast ? options?.arriveAlong : undefined,
    );
    for (let j = 1; j < segment.length; j += 1) {
      out.push(segment[j]!);
    }
  }
  return out;
}

/**
 * Drop intermediate vertices that lie on a straight H/V run so consecutive
 * collinear segments become one segment (fewer direction changes / overlaps).
 * Vertices in `preserve` (e.g. author waypoints) are never removed.
 */
export function mergeCollinear(
  points: readonly Point[],
  preserve: readonly Point[] = [],
): readonly Point[] {
  if (points.length <= 2) return [...points];

  const out: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = out[out.length - 1]!;
    const cur = points[i]!;
    const next = points[i + 1]!;

    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < EPSILON) {
      continue;
    }

    const keep =
      preserve.length > 0 &&
      preserve.some((p) => Math.hypot(p.x - cur.x, p.y - cur.y) < EPSILON);

    if (!keep) {
      const prevHorizontal = Math.abs(prev.y - cur.y) < EPSILON;
      const prevVertical = Math.abs(prev.x - cur.x) < EPSILON;
      const nextHorizontal = Math.abs(cur.y - next.y) < EPSILON;
      const nextVertical = Math.abs(cur.x - next.x) < EPSILON;

      if ((prevHorizontal && nextHorizontal) || (prevVertical && nextVertical)) {
        continue;
      }
    }

    out.push(cur);
  }

  const last = points[points.length - 1]!;
  const tail = out[out.length - 1]!;
  if (Math.hypot(last.x - tail.x, last.y - tail.y) >= EPSILON) {
    out.push(last);
  }
  return out;
}

/**
 * Orientation of the first H-then-V leg from `from` toward `to` (legacy helper
 * for tests / callers that classify a default Manhattan elbow).
 */
export function joiningAxis(from: Point, to: Point): AxisAligned {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  if (dx <= EPSILON) return "vertical";
  if (dy <= EPSILON) return "horizontal";
  return "horizontal";
}

/**
 * Smallest t >= tMin such that `origin + t * dirComponent` lands on a grid line.
 * Returns null when `dirComponent` is ~0 (ray cannot change that coordinate).
 */
export function paramToNextGridLine(
  origin: number,
  dirComponent: number,
  gridUnit: number,
  tMin: number,
): number | null {
  if (gridUnit <= EPSILON || Math.abs(dirComponent) < EPSILON) return null;

  const atMin = origin + tMin * dirComponent;
  let k =
    dirComponent > 0
      ? Math.ceil((atMin - EPSILON) / gridUnit)
      : Math.floor((atMin + EPSILON) / gridUnit);

  let t = (k * gridUnit - origin) / dirComponent;
  if (t + EPSILON < tMin) {
    k += dirComponent > 0 ? 1 : -1;
    t = (k * gridUnit - origin) / dirComponent;
  }
  if (t < EPSILON) return null;
  return t;
}

/** Parameter t >= tMin reaching an exact grid-line coordinate, or null if unreachable. */
export function paramToSpecificGridLine(
  origin: number,
  dirComponent: number,
  lineCoord: number,
  tMin: number,
): number | null {
  if (Math.abs(dirComponent) < EPSILON) return null;
  const t = (lineCoord - origin) / dirComponent;
  if (t + EPSILON < tMin || t < EPSILON) return null;
  return t;
}

function pointAlong(attachment: Point, dir: Point, t: number): Point {
  return {
    x: normalizeZero(attachment.x + dir.x * t),
    y: normalizeZero(attachment.y + dir.y * t),
  };
}

/**
 * Stub end along the outward unit tangent: at least one grid unit out, then at
 * the nearest horizontal or vertical document grid line along that ray.
 */
export function computeExitStubEnd(
  attachment: Point,
  outwardTangent: Point,
  gridUnit: number,
): ExitStub | null {
  if (gridUnit <= EPSILON) return null;
  const dir = normalize(outwardTangent);
  if (length(dir) < EPSILON) return null;

  const minLength = gridUnit;
  const tX = paramToNextGridLine(attachment.x, dir.x, gridUnit, minLength);
  const tY = paramToNextGridLine(attachment.y, dir.y, gridUnit, minLength);

  let t: number;
  let follow: AxisAligned;
  if (tX !== null && tY !== null) {
    if (tX < tY - EPSILON) {
      t = tX;
      follow = "vertical";
    } else if (tY < tX - EPSILON) {
      t = tY;
      follow = "horizontal";
    } else {
      t = tX;
      follow = Math.abs(dir.x) >= Math.abs(dir.y) ? "vertical" : "horizontal";
    }
  } else if (tX !== null) {
    t = tX;
    follow = "vertical";
  } else if (tY !== null) {
    t = tY;
    follow = "horizontal";
  } else {
    t = minLength;
    follow = Math.abs(dir.x) >= Math.abs(dir.y) ? "vertical" : "horizontal";
  }

  const end = pointAlong(attachment, dir, t);
  if (Math.hypot(end.x - attachment.x, end.y - attachment.y) < EPSILON) return null;
  return { end, follow };
}

function prependSource(
  sourcePoint: Point,
  sourceStub: ExitStub | null,
  middle: readonly Point[],
): Point[] {
  const points: Point[] = [];
  if (sourceStub !== null) points.push(sourcePoint);
  for (const p of middle) points.push(p);
  return points;
}

function appendTarget(
  points: readonly Point[],
  targetPoint: Point,
  targetStub: ExitStub | null,
): Point[] {
  if (targetStub === null) return [...points];
  return [...points, targetPoint];
}

/**
 * Expand the middle chain one knot-to-knot span at a time. Each span prefers
 * fewest turns toward that span's next knot (waypoint or stub end) — greedy so
 * a later span cannot rewrite earlier ones. Preference order per span: L,
 * alternate L, mid-Z, alternate mid-Z, exterior Z. The first obstacle-clear
 * candidate wins for intermediate spans; the last span also requires a
 * globally non-self-crossing assembled path. If every greedy leave/arrive
 * combo fails, fall back to depth-first search across spans.
 */
function expandMiddleWithoutSelfCross(
  middleKnots: readonly Point[],
  sourcePoint: Point,
  targetPoint: Point,
  sourceStub: ExitStub | null,
  targetStub: ExitStub | null,
  waypoints: readonly Point[],
  obstacles: readonly Rect[],
): readonly Point[] {
  const leavePreferred = sourceStub?.follow;
  const arrivePreferred = targetStub?.follow;
  const leaveOptions: (AxisAligned | undefined)[] =
    leavePreferred !== undefined
      ? [leavePreferred, opposite(leavePreferred)]
      : [undefined];
  const arriveOptions: (AxisAligned | undefined)[] =
    arrivePreferred !== undefined
      ? [arrivePreferred, opposite(arrivePreferred)]
      : [undefined];

  const tryPath = (middle: readonly Point[]): readonly Point[] | null => {
    if (middleChainCrossesObstacles(middle, obstacles)) return null;
    const assembled = mergeCollinear(
      appendTarget(
        prependSource(sourcePoint, sourceStub, middle),
        targetPoint,
        targetStub,
      ),
      waypoints,
    );
    return polylineHasProperSelfIntersection(assembled) ? null : assembled;
  };

  const expandGreedy = (
    leaveAlong: AxisAligned | undefined,
    arriveAlong: AxisAligned | undefined,
  ): readonly Point[] | null => {
    let prefix: Point[] = [middleKnots[0]!];
    const lastSpan = middleKnots.length - 2;

    for (let spanIndex = 0; spanIndex <= lastSpan; spanIndex += 1) {
      const from = prefix[prefix.length - 1]!;
      const to = middleKnots[spanIndex + 1]!;
      const candidates = expandSegmentCandidates(
        from,
        to,
        spanIndex === 0 ? leaveAlong : undefined,
        spanIndex === lastSpan ? arriveAlong : undefined,
      );

      let chosen: readonly Point[] | null = null;
      for (const span of candidates) {
        const next: Point[] = [...prefix];
        for (let j = 1; j < span.length; j += 1) {
          next.push(span[j]!);
        }
        if (middleChainCrossesObstacles(next, obstacles)) continue;
        if (spanIndex === lastSpan) {
          const assembled = tryPath(next);
          if (assembled !== null) return assembled;
          continue;
        }
        chosen = next;
        break;
      }
      if (spanIndex === lastSpan) return null;
      if (chosen === null) return null;
      prefix = [...chosen];
    }
    return tryPath(prefix);
  };

  const expandDfs = (
    leaveAlong: AxisAligned | undefined,
    arriveAlong: AxisAligned | undefined,
  ): readonly Point[] | null => {
    // Cap exploration so adversarial waypoint sets cannot hang the UI or
    // property tests (each span has ~20 candidates → exponential without a budget).
    const DFS_NODE_BUDGET = 2_500;
    let remaining = DFS_NODE_BUDGET;

    const search = (
      spanIndex: number,
      prefix: readonly Point[],
    ): readonly Point[] | null => {
      if (remaining <= 0) return null;
      remaining -= 1;

      if (spanIndex >= middleKnots.length - 1) {
        return tryPath(prefix);
      }

      const from = prefix[prefix.length - 1]!;
      const to = middleKnots[spanIndex + 1]!;
      const candidates = expandSegmentCandidates(
        from,
        to,
        spanIndex === 0 ? leaveAlong : undefined,
        spanIndex === middleKnots.length - 2 ? arriveAlong : undefined,
      );

      for (const span of candidates) {
        const next: Point[] = [...prefix];
        for (let j = 1; j < span.length; j += 1) {
          next.push(span[j]!);
        }
        if (middleChainCrossesObstacles(next, obstacles)) continue;
        const hit = search(spanIndex + 1, next);
        if (hit !== null) return hit;
      }
      return null;
    };

    return search(0, [middleKnots[0]!]);
  };

  for (const leaveAlong of leaveOptions) {
    for (const arriveAlong of arriveOptions) {
      const hit = expandGreedy(leaveAlong, arriveAlong);
      if (hit !== null) return hit;
    }
  }

  for (const leaveAlong of leaveOptions) {
    for (const arriveAlong of arriveOptions) {
      const hit = expandDfs(leaveAlong, arriveAlong);
      if (hit !== null) return hit;
    }
  }

  const fallbackOpts: {
    leaveAlong?: AxisAligned;
    arriveAlong?: AxisAligned;
  } = {};
  if (sourceStub !== null) fallbackOpts.leaveAlong = sourceStub.follow;
  if (targetStub !== null) fallbackOpts.arriveAlong = targetStub.follow;

  // Prefer a non-self-crossing fallback when the simple expand is clear.
  const fallbackCandidates: {
    leaveAlong?: AxisAligned;
    arriveAlong?: AxisAligned;
  }[] = [fallbackOpts];
  if (sourceStub !== null) {
    fallbackCandidates.push({
      ...fallbackOpts,
      leaveAlong: opposite(sourceStub.follow),
    });
  }
  if (targetStub !== null) {
    fallbackCandidates.push({
      ...fallbackOpts,
      arriveAlong: opposite(targetStub.follow),
    });
  }
  if (sourceStub !== null && targetStub !== null) {
    fallbackCandidates.push({
      leaveAlong: opposite(sourceStub.follow),
      arriveAlong: opposite(targetStub.follow),
    });
  }

  let fallbackAssembled: readonly Point[] | null = null;
  for (const opts of fallbackCandidates) {
    const fallbackMiddle = expandOrthogonal(middleKnots, opts);
    const assembled = mergeCollinear(
      appendTarget(
        prependSource(sourcePoint, sourceStub, fallbackMiddle),
        targetPoint,
        targetStub,
      ),
      waypoints,
    );
    if (!polylineHasProperSelfIntersection(assembled)) {
      return assembled;
    }
    fallbackAssembled ??= assembled;
  }
  return fallbackAssembled ?? mergeCollinear(
    appendTarget(
      prependSource(
        sourcePoint,
        sourceStub,
        expandOrthogonal(middleKnots, fallbackOpts),
      ),
      targetPoint,
      targetStub,
    ),
    waypoints,
  );
}

function assembleOrthogonalPoints(
  sourcePoint: Point,
  targetPoint: Point,
  waypoints: readonly Point[],
  sourceStub: ExitStub | null,
  targetStub: ExitStub | null,
  obstacles: readonly Rect[],
): readonly Point[] {
  const middleStart = sourceStub?.end ?? sourcePoint;
  const middleEnd = targetStub?.end ?? targetPoint;
  return expandMiddleWithoutSelfCross(
    [middleStart, ...waypoints, middleEnd],
    sourcePoint,
    targetPoint,
    sourceStub,
    targetStub,
    waypoints,
    obstacles,
  );
}

export function orthogonalPath(ctx: RoutingContext): ConnectorPathGeometry {
  const ports = resolvePortOutwardTangents(ctx);
  const waypoints = ctx.connector.waypoints;
  const gridUnit = ctx.document.grid.gridUnitPx;
  // Pad node AABBs so mid-channels on a border still count as blocked; the
  // entry/exit stubs remain outside ends and are not part of the checked middle.
  // All diagram nodes are obstacles — not only the connector's endpoints —
  // so an L cannot cut through an intervening shape.
  const obstacles = documentObstacles(ctx, Math.max(1, gridUnit * 0.25));

  const sourceStub =
    ports.source !== null
      ? computeExitStubEnd(ctx.sourcePoint, ports.source, gridUnit)
      : null;
  const targetStub =
    ports.target !== null
      ? computeExitStubEnd(ctx.targetPoint, ports.target, gridUnit)
      : null;

  const points = assembleOrthogonalPoints(
    ctx.sourcePoint,
    ctx.targetPoint,
    waypoints,
    sourceStub,
    targetStub,
    obstacles,
  );
  return {
    kind: "polyline",
    points,
    svgPath: polylineToSvgPath(points),
  };
}
