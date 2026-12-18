/**
 * Shared rounded-polygon path emission for diamond / triangle (and any
 * sharp-cornered polygon). Offsets are equal in **world** space so non-uniform
 * scale keeps corner lengths symmetrical on both edges.
 */

export interface Point2 {
  readonly x: number;
  readonly y: number;
}

export interface RoundedPolygonSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
}

export interface Scale2 {
  readonly scaleX: number;
  readonly scaleY: number;
}

function edgeLength(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointAlong(from: Point2, to: Point2, distance: number): Point2 {
  const len = edgeLength(from, to);
  if (len === 0) return from;
  const t = distance / len;
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

/** Local distance along an edge that maps to `worldRadius` after scale. */
export function localOffsetForWorldRadius(
  from: Point2,
  to: Point2,
  scale: Scale2,
  worldRadius: number,
): number {
  if (worldRadius <= 0) return 0;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return 0;
  const sx = Math.abs(scale.scaleX) || 1;
  const sy = Math.abs(scale.scaleY) || 1;
  const worldPerLocal = Math.hypot((dx / len) * sx, (dy / len) * sy);
  if (worldPerLocal === 0) return 0;
  return worldRadius / worldPerLocal;
}

/** Emit a closed polygon; worldRadius ≤ 0 draws sharp corners. */
export function emitRoundedPolygon(
  points: readonly Point2[],
  worldRadius: number,
  sink: RoundedPolygonSink,
  scale: Scale2 = { scaleX: 1, scaleY: 1 },
): void {
  const n = points.length;
  if (n < 3) return;

  if (worldRadius <= 0) {
    const first = points[0]!;
    sink.moveTo(first.x, first.y);
    for (let i = 1; i < n; i++) {
      const p = points[i]!;
      sink.lineTo(p.x, p.y);
    }
    sink.closePath();
    return;
  }

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]!;
    const curr = points[i]!;
    const next = points[(i + 1) % n]!;
    const lenIn = edgeLength(prev, curr);
    const lenOut = edgeLength(curr, next);
    const offsetIn = Math.min(
      localOffsetForWorldRadius(curr, prev, scale, worldRadius),
      lenIn / 2,
    );
    const offsetOut = Math.min(
      localOffsetForWorldRadius(curr, next, scale, worldRadius),
      lenOut / 2,
    );
    const start = pointAlong(curr, prev, offsetIn);
    const end = pointAlong(curr, next, offsetOut);
    if (i === 0) sink.moveTo(start.x, start.y);
    else sink.lineTo(start.x, start.y);
    sink.quadraticCurveTo(curr.x, curr.y, end.x, end.y);
  }
  sink.closePath();
}

/** Begin a rounded polygon on a canvas context. */
export function beginRoundedPolygonPath(
  ctx: CanvasRenderingContext2D,
  points: readonly Point2[],
  worldRadius: number,
  scale: Scale2 = { scaleX: 1, scaleY: 1 },
): void {
  ctx.beginPath();
  emitRoundedPolygon(points, worldRadius, ctx, scale);
}

/** SVG path `d` for a rounded polygon in local coordinates. */
export function roundedPolygonSvgPath(
  points: readonly Point2[],
  worldRadius: number,
  scale: Scale2 = { scaleX: 1, scaleY: 1 },
): string {
  const parts: string[] = [];
  emitRoundedPolygon(points, worldRadius, {
    moveTo(x, y) {
      parts.push(`M ${x} ${y}`);
    },
    lineTo(x, y) {
      parts.push(`L ${x} ${y}`);
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      parts.push(`Q ${cpx} ${cpy} ${x} ${y}`);
    },
    closePath() {
      parts.push("Z");
    },
  }, scale);
  return parts.join(" ");
}
