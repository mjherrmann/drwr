/**
 * Jump/gap stroke decoration for connector crossings (draw-only).
 */

import type {
  ConnectorCrossingMode,
  ConnectorStrokeOpcode,
  DecoratedConnectorStroke,
  Point,
} from "@drwr/core";

import { jumpRadius } from "./config";

export type StrokeOpcode = ConnectorStrokeOpcode;
export type DecoratedStroke = DecoratedConnectorStroke;

export interface CrossingOnPath {
  readonly s: number;
  readonly role: "upper" | "lower";
}

interface PathSample {
  readonly point: Point;
  readonly tangent: Point;
}

function segmentLength(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function totalLength(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += segmentLength(points[i - 1]!, points[i]!);
  }
  return sum;
}

function sampleAt(points: readonly Point[], s: number): PathSample | null {
  if (points.length < 2) return null;
  const total = totalLength(points);
  const clamped = Math.min(Math.max(s, 0), total);
  let remaining = clamped;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = segmentLength(a, b);
    if (len < 1e-12) continue;
    if (remaining <= len || i === points.length - 2) {
      const t = Math.min(1, remaining / len);
      const tangent = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      return {
        point: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) },
        tangent,
      };
    }
    remaining -= len;
  }
  return null;
}

function pointAt(points: readonly Point[], s: number): Point | null {
  return sampleAt(points, s)?.point ?? null;
}

function angleOf(from: Point, to: Point): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function polylineOpcodes(points: readonly Point[]): StrokeOpcode[] {
  if (points.length === 0) return [];
  const ops: StrokeOpcode[] = [{ op: "move", p: { ...points[0]! } }];
  for (let i = 1; i < points.length; i++) {
    ops.push({ op: "line", p: { ...points[i]! } });
  }
  return ops;
}

/** Points along the polyline from arc-length `from` to `to` (inclusive). */
function pointsBetween(points: readonly Point[], from: number, to: number): Point[] {
  if (to <= from + 1e-12) return [];
  const start = pointAt(points, from);
  if (start === null) return [];
  const out: Point[] = [{ ...start }];
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = segmentLength(a, b);
    const segStart = walked;
    const segEnd = walked + len;
    walked = segEnd;

    if (segEnd <= from + 1e-12) continue;
    if (segStart >= to - 1e-12) break;

    if (segEnd >= to - 1e-12) {
      const end = pointAt(points, to);
      if (end !== null) {
        const last = out[out.length - 1]!;
        if (Math.hypot(end.x - last.x, end.y - last.y) > 1e-12) out.push(end);
      }
      break;
    }

    const last = out[out.length - 1]!;
    if (Math.hypot(b.x - last.x, b.y - last.y) > 1e-12) out.push({ ...b });
  }
  return out;
}

function vertexDistances(points: readonly Point[], s: number): number {
  let walked = 0;
  let best = Math.abs(s);
  for (let i = 1; i < points.length; i++) {
    walked += segmentLength(points[i - 1]!, points[i]!);
    best = Math.min(best, Math.abs(s - walked));
  }
  return best;
}

function mergeIntervals(
  intervals: readonly { readonly start: number; readonly end: number }[],
): { start: number; end: number }[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [
    { start: sorted[0]!.start, end: sorted[0]!.end },
  ];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!;
    const last = merged[merged.length - 1]!;
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ start: cur.start, end: cur.end });
    }
  }
  return merged;
}

function decorateGap(
  points: readonly Point[],
  crossings: readonly CrossingOnPath[],
  radius: number,
): DecoratedStroke | null {
  const total = totalLength(points);
  if (total < 1e-12) return null;

  const intervals = crossings
    .filter((c) => c.role === "lower")
    .map((c) => ({
      start: Math.max(0, c.s - radius),
      end: Math.min(total, c.s + radius),
    }))
    .filter((iv) => iv.end > iv.start + 1e-12);

  const merged = mergeIntervals(intervals);
  if (merged.length === 0) return null;

  const opcodes: StrokeOpcode[] = [];
  let cursor = 0;
  for (const gap of merged) {
    if (gap.start > cursor + 1e-12) {
      opcodes.push(...polylineOpcodes(pointsBetween(points, cursor, gap.start)));
    }
    cursor = gap.end;
  }
  if (cursor < total - 1e-12) {
    opcodes.push(...polylineOpcodes(pointsBetween(points, cursor, total)));
  }
  return opcodes.length === 0 ? null : { opcodes };
}

function selectJumpSites(
  points: readonly Point[],
  crossings: readonly CrossingOnPath[],
  radius: number,
): number[] {
  const total = totalLength(points);
  const candidates = crossings
    .filter((c) => c.role === "upper")
    .map((c) => c.s)
    .filter((s) => s >= radius && s <= total - radius)
    .sort((a, b) => a - b);

  const accepted: number[] = [];
  for (const s of candidates) {
    const conflictIdx = accepted.findIndex((prev) => Math.abs(prev - s) < 2 * radius);
    if (conflictIdx < 0) {
      accepted.push(s);
      continue;
    }
    // Overlapping: skip the event closer to a path vertex (Requirement 4.4).
    const conflict = accepted[conflictIdx]!;
    if (vertexDistances(points, s) >= vertexDistances(points, conflict)) {
      accepted[conflictIdx] = s;
    }
  }
  return accepted.sort((a, b) => a - b);
}

function decorateJump(
  points: readonly Point[],
  crossings: readonly CrossingOnPath[],
  radius: number,
): DecoratedStroke | null {
  const sites = selectJumpSites(points, crossings, radius);
  if (sites.length === 0) return null;

  const opcodes: StrokeOpcode[] = [];
  let cursor = 0;

  for (const s of sites) {
    const sample = sampleAt(points, s);
    if (sample === null) continue;
    const { point: P, tangent: T } = sample;
    const A = { x: P.x - radius * T.x, y: P.y - radius * T.y };
    const B = { x: P.x + radius * T.x, y: P.y + radius * T.y };

    const before = pointsBetween(points, cursor, s - radius);
    if (opcodes.length === 0) {
      if (before.length > 0) {
        opcodes.push(...polylineOpcodes(before));
        const last = before[before.length - 1]!;
        if (Math.hypot(last.x - A.x, last.y - A.y) > 1e-9) {
          opcodes.push({ op: "line", p: A });
        }
      } else {
        opcodes.push({ op: "move", p: A });
      }
    } else {
      for (const p of before.slice(1)) {
        opcodes.push({ op: "line", p });
      }
      opcodes.push({ op: "line", p: A });
    }

    // Left-of-direction semicircle: anticlockwise from A to B bulges along N=(-Ty,Tx).
    opcodes.push({
      op: "arc",
      center: { ...P },
      radius,
      startAngle: angleOf(P, A),
      endAngle: angleOf(P, B),
      anticlockwise: true,
    });

    cursor = s + radius;
  }

  const after = pointsBetween(points, cursor, totalLength(points));
  for (const p of after) {
    if (opcodes.length === 0) {
      opcodes.push({ op: "move", p });
    } else {
      opcodes.push({ op: "line", p });
    }
  }

  return opcodes.length === 0 ? null : { opcodes };
}

/**
 * Build decorated stroke opcodes for one connector path.
 * Returns `null` when mode is `"none"` or no decoration applies.
 */
export function decorateConnectorStroke(
  points: readonly Point[],
  crossingsOnThisPath: readonly CrossingOnPath[],
  mode: ConnectorCrossingMode,
  strokeWidth: number,
): DecoratedStroke | null {
  if (mode === "none" || crossingsOnThisPath.length === 0 || points.length < 2) {
    return null;
  }

  const radius = jumpRadius(strokeWidth);
  if (mode === "jump") {
    return decorateJump(points, crossingsOnThisPath, radius);
  }
  if (mode === "gap") {
    return decorateGap(points, crossingsOnThisPath, radius);
  }
  return null;
}
