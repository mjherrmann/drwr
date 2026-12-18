import { describe, expect, it } from "vitest";

import { NodeShapeGroup } from "./NodeShapeGroup";
import { getTransformedCorners } from "../geometry";
import { applyMatrix } from "../geometry";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";

function node(overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "t",
    bounds: { x: 10, y: 20, width: 40, height: 30 },
    ...overrides,
  });
}

describe("NodeShapeGroup.buildTransform", () => {
  it("uses the Base_Bounds center as pivot", () => {
    const t = NodeShapeGroup.buildTransform(node({ rotation: 45, scaleX: 2, scaleY: 3 }));
    expect(t.pivot).toEqual({ x: 20, y: 15 });
    expect(t.rotationDeg).toBe(45);
    expect(t.scaleX).toBe(2);
    expect(t.scaleY).toBe(3);
  });
});

describe("NodeShapeGroup.toMatrix", () => {
  it("maps local corners to the same world corners as getTransformedCorners", () => {
    const n = node({ rotation: 33, scaleX: 1.5, scaleY: 0.7 });
    const matrix = NodeShapeGroup.toMatrix(n);
    const corners = getTransformedCorners(n);
    const local = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 30 },
      { x: 0, y: 30 },
    ];
    local.forEach((p, i) => {
      const via = applyMatrix(matrix, p);
      expect(via.x).toBeCloseTo(corners[i]!.x, 6);
      expect(via.y).toBeCloseTo(corners[i]!.y, 6);
    });
  });
});

describe("NodeShapeGroup SVG transforms", () => {
  it("outer transform positions at Base_Bounds origin", () => {
    expect(NodeShapeGroup.outerSvgTransform(node())).toBe("translate(10, 20)");
  });

  it("inner transform is a pivot-centered rotate/scale", () => {
    const s = NodeShapeGroup.innerSvgTransform(node({ rotation: 90, scaleX: 2, scaleY: 2 }));
    expect(s).toContain("translate(20, 15)");
    expect(s).toContain("rotate(90)");
    expect(s).toContain("scale(2, 2)");
    expect(s).toContain("translate(-20, -15)");
  });
});
