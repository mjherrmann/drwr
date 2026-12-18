import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  buildNodeTransformMatrix,
  getTransformedCorners,
  mapLocalToWorld,
  mapWorldToLocal,
  pointInTransformedRect,
} from "./transform";
import { applyMatrix } from "./matrix";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord, type Point } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function node(overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "t",
    bounds: { x: 10, y: 20, width: 40, height: 30 },
    ...overrides,
  });
}

describe("mapLocalToWorld / mapWorldToLocal", () => {
  it("are inverses for arbitrary transforms", () => {
    fc.assert(
      fc.property(
        finite(-100, 100),
        finite(-100, 100),
        finite(0, 360),
        finite(0.1, 5),
        finite(0.1, 5),
        finite(-50, 50),
        finite(-50, 50),
        (x, y, rotation, scaleX, scaleY, lx, ly) => {
          const n = node({ bounds: { x, y, width: 40, height: 30 }, rotation, scaleX, scaleY });
          const local: Point = { x: lx, y: ly };
          const back = mapWorldToLocal(mapLocalToWorld(local, n), n);
          expect(back.x).toBeCloseTo(local.x, 4);
          expect(back.y).toBeCloseTo(local.y, 4);
        },
      ),
    );
  });
});

describe("buildNodeTransformMatrix", () => {
  it("agrees with mapLocalToWorld", () => {
    fc.assert(
      fc.property(finite(0, 360), finite(0.2, 4), finite(0.2, 4), (rotation, scaleX, scaleY) => {
        const n = node({ rotation, scaleX, scaleY });
        const m = buildNodeTransformMatrix(n);
        for (const local of [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 30 },
          { x: 20, y: 15 },
        ]) {
          const viaMatrix = applyMatrix(m, local);
          const viaMap = mapLocalToWorld(local, n);
          expect(viaMatrix.x).toBeCloseTo(viaMap.x, 6);
          expect(viaMatrix.y).toBeCloseTo(viaMap.y, 6);
        }
      }),
    );
  });
});

describe("pointInTransformedRect", () => {
  it("accepts the center and rejects far points", () => {
    const n = node({ rotation: 37, scaleX: 1.5, scaleY: 0.8 });
    const center = mapLocalToWorld({ x: 20, y: 15 }, n);
    expect(pointInTransformedRect(center, n)).toBe(true);
    expect(pointInTransformedRect({ x: 100000, y: 100000 }, n)).toBe(false);
  });
});

describe("getTransformedCorners", () => {
  it("returns four corners matching the matrix", () => {
    const n = node({ rotation: 45, scaleX: 2, scaleY: 1 });
    const corners = getTransformedCorners(n);
    expect(corners).toHaveLength(4);
    const topLeft = mapLocalToWorld({ x: 0, y: 0 }, n);
    expect(corners[0]!.x).toBeCloseTo(topLeft.x, 6);
    expect(corners[0]!.y).toBeCloseTo(topLeft.y, 6);
  });
});
