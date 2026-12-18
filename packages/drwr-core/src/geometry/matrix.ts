/**
 * Minimal 2D affine matrix helpers (SVG/`DOMMatrix` component convention).
 *
 * A matrix `{ a, b, c, d, e, f }` maps a point `(x, y)` to
 * `(a·x + c·y + e, b·x + d·y + f)`. {@link multiplyMatrix} composes transforms
 * so that the right-hand operand is applied first.
 */

import type { Point } from "../types";

export interface AffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export function identityMatrix(): AffineMatrix {
  return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
}

export function translationMatrix(tx: number, ty: number): AffineMatrix {
  return { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty };
}

export function scaleMatrix(sx: number, sy: number): AffineMatrix {
  return { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 };
}

export function rotationMatrix(angleDeg: number): AffineMatrix {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
}

/** Compose `m1` and `m2` such that `m2` is applied first, then `m1`. */
export function multiplyMatrix(m1: AffineMatrix, m2: AffineMatrix): AffineMatrix {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

/** Compose a chain of matrices left-to-right; the first entry is applied last. */
export function composeMatrices(matrices: readonly AffineMatrix[]): AffineMatrix {
  return matrices.reduce(multiplyMatrix, identityMatrix());
}

export function applyMatrix(m: AffineMatrix, point: Point): Point {
  return {
    x: m.a * point.x + m.c * point.y + m.e,
    y: m.b * point.x + m.d * point.y + m.f,
  };
}
