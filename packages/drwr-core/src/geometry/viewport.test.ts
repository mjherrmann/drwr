import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { computeCullingRect, screenSizeToWorld, screenToWorld, worldToScreen, type ViewportTransform } from "./viewport";
import type { Point } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe("worldToScreen / screenToWorld", () => {
  it("are inverses for non-zero zoom", () => {
    fc.assert(
      fc.property(
        finite(-1000, 1000),
        finite(-1000, 1000),
        finite(-500, 500),
        finite(-500, 500),
        finite(0.1, 8),
        (x, y, panX, panY, zoom) => {
          const t: ViewportTransform = { panX, panY, zoom };
          const world: Point = { x, y };
          const back = screenToWorld(worldToScreen(world, t), t);
          expect(back.x).toBeCloseTo(world.x, 4);
          expect(back.y).toBeCloseTo(world.y, 4);
        },
      ),
    );
  });

  it("applies zoom then pan", () => {
    const t: ViewportTransform = { panX: 5, panY: 7, zoom: 2 };
    expect(worldToScreen({ x: 10, y: 20 }, t)).toEqual({ x: 25, y: 47 });
  });
});

describe("screenSizeToWorld", () => {
  it("scales inversely with zoom so chrome stays constant on screen", () => {
    expect(screenSizeToWorld(8, 1)).toBe(8);
    expect(screenSizeToWorld(8, 2)).toBe(4);
    expect(screenSizeToWorld(8, 0.5)).toBe(16);
  });
});

describe("computeCullingRect", () => {
  it("returns full canvas in world coords at identity transform", () => {
    const rect = computeCullingRect(0, 0, 1, 800, 600);
    expect(rect).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it("accounts for pan offset", () => {
    // panX=100 means world shifted right on screen → visible world starts at -100/1 = -100
    const rect = computeCullingRect(100, 200, 1, 800, 600);
    expect(rect).toEqual({ x: -100, y: -200, width: 800, height: 600 });
  });

  it("accounts for zoom", () => {
    // zoom=2 means world is magnified → visible area is half as wide in world coords
    const rect = computeCullingRect(0, 0, 2, 800, 600);
    expect(rect).toEqual({ x: 0, y: 0, width: 400, height: 300 });
  });

  it("combines pan and zoom", () => {
    const rect = computeCullingRect(100, 200, 2, 800, 600);
    expect(rect).toEqual({ x: -50, y: -100, width: 400, height: 300 });
  });

  it("treats non-positive zoom as 1", () => {
    const rect = computeCullingRect(0, 0, 0, 800, 600);
    expect(rect).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it("top-left corner matches screenToWorld(0,0)", () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(0.1, 8),
        fc.integer({ min: 100, max: 4000 }),
        fc.integer({ min: 100, max: 4000 }),
        (panX, panY, zoom, w, h) => {
          const rect = computeCullingRect(panX, panY, zoom, w, h);
          const topLeft = screenToWorld({ x: 0, y: 0 }, { panX, panY, zoom });
          expect(rect.x).toBeCloseTo(topLeft.x, 4);
          expect(rect.y).toBeCloseTo(topLeft.y, 4);
        },
      ),
    );
  });

  it("bottom-right corner matches screenToWorld(canvasWidth, canvasHeight)", () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(0.1, 8),
        fc.integer({ min: 100, max: 4000 }),
        fc.integer({ min: 100, max: 4000 }),
        (panX, panY, zoom, w, h) => {
          const rect = computeCullingRect(panX, panY, zoom, w, h);
          const bottomRight = screenToWorld({ x: w, y: h }, { panX, panY, zoom });
          expect(rect.x + rect.width).toBeCloseTo(bottomRight.x, 4);
          expect(rect.y + rect.height).toBeCloseTo(bottomRight.y, 4);
        },
      ),
    );
  });
});
