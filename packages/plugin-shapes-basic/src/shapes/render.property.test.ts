import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { mapLocalToWorld, NodeShapeGroup } from "@drwr/core";
import {
  applyMatrix,
  identityMatrix,
  multiplyMatrix,
  rotationMatrix,
  scaleMatrix,
  translationMatrix,
} from "@drwr/core";

import { DIAGRAM_MVP_CONFIG } from "../config";
import { resolvePortWorld } from "../ports/ports";
import { createBasicShapeNodeTypes } from "./index";
import { asNodeId } from "@drwr/core";

const RAD_TO_DEG = 180 / Math.PI;
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

class MatrixRecordingContext {
  current = identityMatrix();
  private stack: ReturnType<typeof identityMatrix>[] = [];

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

describe("shape rotation and scale render parity", () => {
  const types = createBasicShapeNodeTypes();

  it.each(types.map((t) => [t.typeId, t] as const))(
    "%s NodeShapeGroup transform matches across backends",
    (typeId, def) => {
      fc.assert(
        fc.property(
          finite(-200, 200),
          finite(-200, 200),
          finite(0, 360),
          finite(0.2, 4),
          finite(0.2, 4),
          finite(0, 1),
          finite(0, 1),
          (x, y, rotation, scaleX, scaleY, fillOpacity, strokeOpacity) => {
            const node = def.createDefault({
              id: asNodeId(`parity-${typeId}`),
              bounds: { x, y, width: 80, height: 60 },
              rotation,
              scaleX,
              scaleY,
              style: {
                fill: "#3366cc",
                stroke: "#111827",
                strokeWidth: 1,
                strokeDasharray: "solid",
                fillOpacity,
                strokeOpacity,
              },
            });

            const svgMatrix = NodeShapeGroup.toMatrix(node);
            const ctx = new MatrixRecordingContext();
            NodeShapeGroup.beginCanvas(ctx as unknown as CanvasRenderingContext2D, node);
            const canvasMatrix = ctx.current;

            const corners = [
              { x: 0, y: 0 },
              { x: 80, y: 0 },
              { x: 80, y: 60 },
              { x: 0, y: 60 },
            ];
            const tol = DIAGRAM_MVP_CONFIG.renderParityTolerance;
            for (const corner of corners) {
              const s = applyMatrix(svgMatrix, corner);
              const c = applyMatrix(canvasMatrix, corner);
              expect(Math.abs(s.x - c.x)).toBeLessThanOrEqual(tol);
              expect(Math.abs(s.y - c.y)).toBeLessThanOrEqual(tol);
            }
          },
        ),
      );
    },
  );

  it("resolvePortWorld follows rotation for square ports", () => {
    const square = types.find((t) => t.typeId === "square")!;
    const node = square.createDefault({
      id: asNodeId("sq"),
      bounds: { x: 0, y: 0, width: 80, height: 80 },
      rotation: 90,
    });
    const north = resolvePortWorld(node, "north", square.getPorts);
    expect(north.position.x).toBeCloseTo(80, 1);
    expect(north.position.y).toBeCloseTo(40, 1);
    expect(north.tangent.x).toBeCloseTo(1, 1);
    expect(north.tangent.y).toBeCloseTo(0, 1);
  });

  it("resolvePortWorld follows scale for rectangle ports", () => {
    const rectangle = types.find((t) => t.typeId === "rectangle")!;
    const node = rectangle.createDefault({
      id: asNodeId("rect"),
      bounds: { x: 10, y: 20, width: 100, height: 50 },
      scaleX: 2,
      scaleY: 1,
    });
    const east = resolvePortWorld(node, "east", rectangle.getPorts);
    expect(east.position.x).toBeCloseTo(160, 1);
    expect(east.position.y).toBeCloseTo(45, 1);
  });

  it("resolvePortWorld places the nw corner port on a rotated square", () => {
    const square = types.find((t) => t.typeId === "square")!;
    const node = square.createDefault({
      id: asNodeId("sq-nw"),
      bounds: { x: 0, y: 0, width: 80, height: 80 },
      rotation: 90,
    });
    const nw = resolvePortWorld(node, "nw", square.getPorts);
    const expected = mapLocalToWorld({ x: 0, y: 0 }, node);
    expect(nw.position.x).toBeCloseTo(expected.x, 6);
    expect(nw.position.y).toBeCloseTo(expected.y, 6);
    // 90° clockwise rotation of the top-left corner lands at (80, 0).
    expect(nw.position.x).toBeCloseTo(80, 1);
    expect(nw.position.y).toBeCloseTo(0, 1);
  });
});

describe("Property 1: shape triad completeness", () => {
  it("all five types register complete renderer triads", () => {
    for (const def of createBasicShapeNodeTypes()) {
      expect(def.renderers.svg).toBeDefined();
      expect(def.renderers.canvas2d).toBeDefined();
      expect(def.renderers.json).toBeDefined();
      expect(typeof def.renderers.svg.drawLocal).toBe("function");
      expect(typeof def.renderers.canvas2d.drawLocal).toBe("function");
      expect(typeof def.renderers.json.serialize).toBe("function");
      expect(typeof def.renderers.json.deserialize).toBe("function");
    }
  });
});
