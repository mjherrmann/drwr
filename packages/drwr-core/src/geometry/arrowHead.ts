/**
 * Arrow-head geometry shared by both connector render backends (Requirement 8.5).
 *
 * `arrowHeadShape` turns an endpoint (`tip`) plus the path's travel direction into
 * a backend-agnostic shape: a closed polygon for `triangle`/`diamond`, or a circle
 * for `circle`. The polygon's first vertex is always the tip, so the head stays
 * aligned to the path tangent — including when the attached node (and therefore the
 * port tangent) is rotated (Property 7). SVG renderers use {@link arrowHeadSvgPath};
 * canvas renderers use {@link drawArrowHeadCanvas}.
 */

import type { ArrowHeadKind, Point } from "../types";

/** Inputs for computing an arrow head at a connector endpoint. */
export interface ArrowHeadParams {
  readonly kind: ArrowHeadKind;
  /** Endpoint position (arrow tip) in world space. */
  readonly tip: Point;
  /** Travel direction into the tip (need not be unit length). */
  readonly direction: Point;
  /** Arrow length in world units. */
  readonly size: number;
}

/** A resolved arrow head: a closed polygon or a circle (kind-dependent). */
export interface ArrowHeadShape {
  readonly kind: ArrowHeadKind;
  /** Closed-polygon vertices for `triangle`/`diamond`; empty otherwise. */
  readonly polygon: readonly Point[];
  /** Present for `circle` heads. */
  readonly circle?: { readonly center: Point; readonly radius: number };
}

/** Half-width of a triangle/diamond head as a fraction of its length. */
const ARROW_HALF_WIDTH_RATIO = 0.3;

function unit(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

/**
 * How far a round-joined head stroke extends past its geometric tip along the path tangent.
 * Used when callers want the outer stroke edge on the attachment; renderers that put the
 * filled tip on the port leave this unused so the triangle tip meets the perimeter.
 */
export function arrowHeadStrokeOverhang(kind: ArrowHeadKind, strokeWidth: number): number {
  if (strokeWidth <= 0 || kind === "none") return 0;
  // Round joins / circle outlines extend half the stroke past the geometric tip.
  return strokeWidth / 2;
}

/** Tip pulled back along `-direction` by `inset` world units. */
export function insetArrowTip(tip: Point, direction: Point, inset: number): Point {
  if (inset <= 0) return tip;
  const dir = unit(direction);
  return { x: tip.x - dir.x * inset, y: tip.y - dir.y * inset };
}

export function arrowHeadShape(params: ArrowHeadParams): ArrowHeadShape {
  const { kind, tip, size } = params;
  if (kind === "none" || size <= 0) return { kind, polygon: [] };

  const dir = unit(params.direction);
  const normal: Point = { x: -dir.y, y: dir.x };
  const half = size * ARROW_HALF_WIDTH_RATIO;
  const back: Point = { x: tip.x - dir.x * size, y: tip.y - dir.y * size };

  if (kind === "triangle") {
    return {
      kind,
      polygon: [
        tip,
        { x: back.x + normal.x * half, y: back.y + normal.y * half },
        { x: back.x - normal.x * half, y: back.y - normal.y * half },
      ],
    };
  }

  if (kind === "diamond") {
    const mid: Point = { x: tip.x - dir.x * (size / 2), y: tip.y - dir.y * (size / 2) };
    return {
      kind,
      polygon: [
        tip,
        { x: mid.x + normal.x * half, y: mid.y + normal.y * half },
        back,
        { x: mid.x - normal.x * half, y: mid.y - normal.y * half },
      ],
    };
  }

  const radius = size / 2;
  return {
    kind,
    polygon: [],
    circle: { center: { x: tip.x - dir.x * radius, y: tip.y - dir.y * radius }, radius },
  };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, "");
}

/** Closed SVG path `d` for a polygon arrow head (empty string when not a polygon). */
export function arrowHeadSvgPath(shape: ArrowHeadShape): string {
  if (shape.polygon.length === 0) return "";
  const [first, ...rest] = shape.polygon;
  const head = `M ${fmt(first!.x)} ${fmt(first!.y)}`;
  const tail = rest.map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`).join(" ");
  return `${head} ${tail} Z`;
}

/** Fill an arrow head into a 2D canvas context. */
export function drawArrowHeadCanvas(
  ctx: CanvasRenderingContext2D,
  shape: ArrowHeadShape,
  fill: string,
  strokeWidth = 0,
): void {
  const strokeHead = (): void => {
    if (strokeWidth <= 0) return;
    ctx.strokeStyle = fill;
    ctx.lineWidth = strokeWidth;
    // Round join avoids a long miter spike past the filled tip (visible at high zoom).
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    ctx.stroke();
  };

  if (shape.circle !== undefined) {
    ctx.beginPath();
    ctx.arc(shape.circle.center.x, shape.circle.center.y, shape.circle.radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    strokeHead();
    return;
  }
  if (shape.polygon.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(shape.polygon[0]!.x, shape.polygon[0]!.y);
  for (let i = 1; i < shape.polygon.length; i += 1) {
    ctx.lineTo(shape.polygon[i]!.x, shape.polygon[i]!.y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  strokeHead();
}
