import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  computeEffectiveGridUnit,
  gridLineRange,
  isRectCornerSnappedToGrid,
  snapAngleToStep,
  snapNodeAabbTranslationDelta,
  snapPoint,
  snapRectDimensions,
  snapRectOrigin,
  snapScalar,
} from "./grid";
import { GRID_ZOOM_SCALE_MAX, GRID_ZOOM_SCALE_MIN } from "../config";
import { computeTransformOverlayRect } from "../render/transformOverlay";
import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord } from "../types";

function node(overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "t",
    bounds: { x: 0, y: 0, width: 40, height: 30 },
    ...overrides,
  });
}

describe("computeEffectiveGridUnit", () => {
  const base = 16;

  it("returns base unit at neutral zoom levels", () => {
    expect(computeEffectiveGridUnit(base, 0.5)).toBe(16);
    expect(computeEffectiveGridUnit(base, 1.0)).toBe(16);
    expect(computeEffectiveGridUnit(base, 1.5)).toBe(16);
  });

  it("coarsens when zoomed out past the floor band", () => {
    // Floor is base * GRID_ZOOM_SCALE_MIN; zoom must push on-screen size below that.
    expect(computeEffectiveGridUnit(base, GRID_ZOOM_SCALE_MIN / 2)).toBe(32);
  });

  it("refines when zoomed in past the ceiling band", () => {
    expect(computeEffectiveGridUnit(base, 3.0)).toBe(8);
  });

  it("handles extreme zoom values", () => {
    // Floor 0.5 → coarsen until on-screen cell ≥ 8px (base 16).
    expect(computeEffectiveGridUnit(base, 0.1)).toBe(128);
    expect(computeEffectiveGridUnit(base, 4.0)).toBe(4);
  });

  it("returns base unchanged for non-positive inputs", () => {
    expect(computeEffectiveGridUnit(0, 1)).toBe(0);
    expect(computeEffectiveGridUnit(-8, 1)).toBe(-8);
    expect(computeEffectiveGridUnit(base, 0)).toBe(base);
    expect(computeEffectiveGridUnit(base, -1)).toBe(base);
  });
});

describe("Property 1: Power-of-2 ratio invariant", () => {
  it("effective / baseUnit is always a power of two", () => {
    const isPowerOfTwo = (ratio: number): boolean => {
      if (ratio <= 0) return false;
      const log2 = Math.log2(ratio);
      return Math.abs(log2 - Math.round(log2)) < 1e-9;
    };

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 256 }),
        fc.double({ min: 0.1, max: 4, noNaN: true, noDefaultInfinity: true }),
        (baseUnit, zoom) => {
          const effective = computeEffectiveGridUnit(baseUnit, zoom);
          expect(isPowerOfTwo(effective / baseUnit)).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("Property 2: Screen cell size within band", () => {
  it("keeps on-screen cell size within the configured band when adapted", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 256 }),
        fc.double({ min: 0.1, max: 4, noNaN: true, noDefaultInfinity: true }),
        (baseUnit, zoom) => {
          const effective = computeEffectiveGridUnit(baseUnit, zoom);
          if (effective === baseUnit) return;
          const screenPx = effective * zoom;
          const minScreenPx = baseUnit * GRID_ZOOM_SCALE_MIN;
          const maxScreenPx = baseUnit * GRID_ZOOM_SCALE_MAX;
          expect(screenPx).toBeGreaterThanOrEqual(minScreenPx - 1e-9);
          expect(screenPx).toBeLessThanOrEqual(maxScreenPx + 1e-9);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("Property 3: Coarse snap positions on base grid", () => {
  it("snapScalar(c, base × 2^k) is a multiple of base for k ≥ 0", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 256 }),
        fc.integer({ min: 0, max: 6 }),
        fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true }),
        (base, k, c) => {
          const coarseUnit = base * 2 ** k;
          const snapped = snapScalar(c, coarseUnit);
          expect(Math.abs(snapped % base)).toBeLessThan(1e-9);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("snapPoint", () => {
  it("rounds to the nearest grid intersection", () => {
    expect(snapPoint({ x: 17, y: 3 }, 16)).toEqual({ x: 16, y: 0 });
    expect(snapPoint({ x: 24, y: 40 }, 16)).toEqual({ x: 32, y: 48 });
  });

  it("never returns -0 when a negative coordinate rounds to zero", () => {
    const snapped = snapPoint({ x: -3, y: -0.4 }, 16);
    expect(Object.is(snapped.x, 0)).toBe(true);
    expect(Object.is(snapped.y, 0)).toBe(true);
  });
});

describe("gridLineRange", () => {
  it("enumerates multiples within an inclusive range", () => {
    expect(gridLineRange(0, 48, 16)).toEqual([0, 16, 32, 48]);
    expect(gridLineRange(-20, 20, 16)).toEqual([-16, 0, 16]);
  });

  it("returns empty for an empty range or non-positive unit", () => {
    expect(gridLineRange(10, 0, 16)).toEqual([]);
    expect(gridLineRange(0, 10, 0)).toEqual([]);
    expect(gridLineRange(0, 10, -4)).toEqual([]);
  });

  it("normalizes -0 to 0", () => {
    const lines = gridLineRange(-16, 0, 16);
    expect(Object.is(lines[lines.length - 1], 0)).toBe(true);
  });
});

describe("snapRectOrigin", () => {
  it("snaps the top-left and preserves width and height for positive coordinates", () => {
    expect(snapRectOrigin({ x: 17, y: 3, width: 10, height: 20 }, 16)).toEqual({
      x: 16,
      y: 0,
      width: 10,
      height: 20,
    });
  });

  it("handles negative coordinates", () => {
    expect(snapRectOrigin({ x: -17, y: -20, width: 8, height: 8 }, 16)).toEqual({
      x: -16,
      y: -16,
      width: 8,
      height: 8,
    });
  });

  it("handles fractional coordinates", () => {
    expect(snapRectOrigin({ x: 7.9, y: 8.1, width: 5, height: 5 }, 16)).toEqual({
      x: 0,
      y: 16,
      width: 5,
      height: 5,
    });
  });

  it("returns the rect unchanged for a non-positive grid unit", () => {
    const rect = { x: 3.3, y: 7.7, width: 5, height: 5 };
    expect(snapRectOrigin(rect, 0)).toEqual(rect);
    expect(snapRectOrigin(rect, -8)).toEqual(rect);
  });
});

describe("snapNodeAabbTranslationDelta", () => {
  it("matches direct origin snap for an unrotated, unscaled node", () => {
    const n = node({ bounds: { x: 17, y: 3, width: 20, height: 20 } });
    const delta = snapNodeAabbTranslationDelta(n, 16);
    const direct = snapPoint({ x: n.bounds.x, y: n.bounds.y }, 16);
    expect(delta).toEqual({ dx: direct.x - n.bounds.x, dy: direct.y - n.bounds.y });
  });

  const distanceToGrid = (value: number, unit: number): number => {
    const r = Math.abs(value % unit);
    return Math.min(r, unit - r);
  };

  it("lands a rotated node's AABB origin on the grid", () => {
    const n = node({ bounds: { x: 5, y: 7, width: 40, height: 30 }, rotation: 45 });
    const aabb = computeTransformOverlayRect(n);
    const { dx, dy } = snapNodeAabbTranslationDelta(n, 16);
    expect(distanceToGrid(aabb.x + dx, 16)).toBeLessThan(1e-9);
    expect(distanceToGrid(aabb.y + dy, 16)).toBeLessThan(1e-9);
  });

  it("lands a scaled node's AABB origin on the grid", () => {
    const n = node({ bounds: { x: 3, y: 9, width: 40, height: 30 }, scaleX: 2, scaleY: 1.5 });
    const aabb = computeTransformOverlayRect(n);
    const { dx, dy } = snapNodeAabbTranslationDelta(n, 16);
    expect(distanceToGrid(aabb.x + dx, 16)).toBeLessThan(1e-9);
    expect(distanceToGrid(aabb.y + dy, 16)).toBeLessThan(1e-9);
  });

  it("returns a zero delta for a non-positive grid unit", () => {
    const n = node({ bounds: { x: 17, y: 3, width: 20, height: 20 } });
    expect(snapNodeAabbTranslationDelta(n, 0)).toEqual({ dx: 0, dy: 0 });
  });
});

describe("snapRectDimensions", () => {
  it("rounds width and height to grid multiples", () => {
    expect(snapRectDimensions({ width: 96, height: 83.138 }, 16)).toEqual({
      width: 96,
      height: 80,
    });
  });
});

describe("isRectCornerSnappedToGrid", () => {
  it("is true when origin and size are grid-aligned", () => {
    expect(isRectCornerSnappedToGrid({ x: 16, y: 32, width: 96, height: 80 }, 16)).toBe(true);
  });

  it("is false when height leaves the bottom edge off-grid", () => {
    expect(isRectCornerSnappedToGrid({ x: 16, y: 32, width: 96, height: 83.138 }, 16)).toBe(
      false,
    );
  });
});

describe("snapAngleToStep", () => {
  it("snaps to the nearest multiple of the step", () => {
    expect(snapAngleToStep(44, 15)).toBe(45);
    expect(snapAngleToStep(7, 15)).toBe(0);
    expect(snapAngleToStep(52, 15)).toBe(45);
  });

  it("wraps the result into [0, 360)", () => {
    expect(snapAngleToStep(358, 15)).toBe(0);
    expect(snapAngleToStep(-10, 15)).toBe(345);
    expect(snapAngleToStep(725, 15)).toBe(0);
  });

  it("falls back to plain normalization for a non-positive step", () => {
    expect(snapAngleToStep(370, 0)).toBe(10);
    expect(snapAngleToStep(-30, -5)).toBe(330);
  });
});
