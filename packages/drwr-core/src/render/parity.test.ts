import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { NodeShapeGroup } from "./NodeShapeGroup";
import {
  applyMatrix,
  identityMatrix,
  multiplyMatrix,
  rotationMatrix,
  scaleMatrix,
  translationMatrix,
  type AffineMatrix,
} from "../geometry";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord, type Point } from "../types";

const RAD_TO_DEG = 180 / Math.PI;

/** World-unit tolerance for cross-backend transform parity. */
const RENDER_PARITY_TOLERANCE = 0.5;

/**
 * Minimal CanvasRenderingContext2D stand-in that accumulates the transform
 * matrix produced by the translate/rotate/scale sequence in `beginCanvas`,
 * so the Canvas transform can be compared to the SVG (matrix) transform.
 */
class MatrixRecordingContext {
  current: AffineMatrix = identityMatrix();
  private stack: AffineMatrix[] = [];

  save(): void {
    this.stack.push({ ...this.current });
  }
  restore(): void {
    const prev = this.stack.pop();
    if (prev) this.current = prev;
  }
  translate(tx: number, ty: number): void {
    this.current = multiplyMatrix(this.current, translationMatrix(tx, ty));
  }
  rotate(rad: number): void {
    this.current = multiplyMatrix(this.current, rotationMatrix(rad * RAD_TO_DEG));
  }
  scale(sx: number, sy: number): void {
    this.current = multiplyMatrix(this.current, scaleMatrix(sx, sy));
  }
}

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function node(overrides: Partial<NodeRecord>): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "t",
    bounds: { x: 0, y: 0, width: 40, height: 30 },
    ...overrides,
  });
}

describe("Property 8: render backend equivalence", () => {
  it("Canvas transform matches the SVG (shared-matrix) transform within tolerance", () => {
    fc.assert(
      fc.property(
        finite(-200, 200),
        finite(-200, 200),
        finite(0, 360),
        finite(0.2, 4),
        finite(0.2, 4),
        (x, y, rotation, scaleX, scaleY) => {
          const n = node({ bounds: { x, y, width: 40, height: 30 }, rotation, scaleX, scaleY });

          const svgMatrix = NodeShapeGroup.toMatrix(n);

          const ctx = new MatrixRecordingContext();
          NodeShapeGroup.beginCanvas(ctx as unknown as CanvasRenderingContext2D, n);
          const canvasMatrix = ctx.current;

          const corners: Point[] = [
            { x: 0, y: 0 },
            { x: 40, y: 0 },
            { x: 40, y: 30 },
            { x: 0, y: 30 },
            { x: 20, y: 15 },
          ];
          for (const c of corners) {
            const s = applyMatrix(svgMatrix, c);
            const v = applyMatrix(canvasMatrix, c);
            expect(Math.abs(s.x - v.x)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
            expect(Math.abs(s.y - v.y)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
          }
        },
      ),
    );
  });
});
