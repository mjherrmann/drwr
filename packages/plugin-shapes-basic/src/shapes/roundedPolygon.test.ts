import { describe, expect, it } from "vitest";

import {
  emitRoundedPolygon,
  localOffsetForWorldRadius,
  roundedPolygonSvgPath,
  type Point2,
} from "./roundedPolygon";

const SQUARE: Point2[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

const TRIANGLE: Point2[] = [
  { x: 50, y: 0 },
  { x: 100, y: 80 },
  { x: 0, y: 80 },
];

describe("roundedPolygon", () => {
  it("emits a sharp closed path when radius is 0", () => {
    const d = roundedPolygonSvgPath(SQUARE, 0);
    expect(d).toBe("M 0 0 L 100 0 L 100 100 L 0 100 Z");
  });

  it("emits quadratic corners when radius > 0", () => {
    const d = roundedPolygonSvgPath(SQUARE, 10);
    expect(d).toContain("Q");
    expect(d.startsWith("M ")).toBe(true);
    expect(d.endsWith(" Z")).toBe(true);
    expect(d.match(/Q/g)?.length).toBe(4);
  });

  it("scales local offsets so world edge lengths stay equal under non-uniform scale", () => {
    const scale = { scaleX: 2, scaleY: 0.5 };
    const alongX = localOffsetForWorldRadius({ x: 0, y: 0 }, { x: 100, y: 0 }, scale, 10);
    const alongY = localOffsetForWorldRadius({ x: 0, y: 0 }, { x: 0, y: 100 }, scale, 10);
    expect(alongX).toBeCloseTo(5); // 10 / scaleX
    expect(alongY).toBeCloseTo(20); // 10 / scaleY
  });

  it("clamps radius so corners do not consume more than half an edge", () => {
    const ends: Array<{ x: number; y: number }> = [];
    emitRoundedPolygon(TRIANGLE, 10_000, {
      moveTo(x, y) {
        ends.push({ x, y });
      },
      lineTo(x, y) {
        ends.push({ x, y });
      },
      quadraticCurveTo(_cpx, _cpy, x, y) {
        ends.push({ x, y });
      },
      closePath() {},
    });
    for (const p of ends) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(100);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(80);
    }
    expect(ends.length).toBeGreaterThanOrEqual(6);
  });

  it("ignores polygons with fewer than 3 points", () => {
    expect(roundedPolygonSvgPath([{ x: 0, y: 0 }, { x: 1, y: 1 }], 4)).toBe("");
  });
});
