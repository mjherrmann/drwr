import { describe, expect, it } from "vitest";

import {
  multiTouchPanDelta,
  multiTouchPinchFactor,
  touchDistance,
  touchMidpoint,
  MULTI_TOUCH_PINCH_MIN_RATIO,
} from "./multiTouchViewport";

describe("multiTouchViewport", () => {
  it("computes midpoint of two screen points", () => {
    expect(touchMidpoint({ x: 0, y: 0 }, { x: 100, y: 50 })).toEqual({ x: 50, y: 25 });
  });

  it("computes distance between two screen points", () => {
    expect(touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it("computes pan delta from midpoint movement", () => {
    expect(
      multiTouchPanDelta({ x: 10, y: 20 }, { x: 40, y: 5 }),
    ).toEqual({ dx: 30, dy: -15 });
  });

  it("computes pinch factor from distance ratio", () => {
    expect(multiTouchPinchFactor(100, 150)).toBeCloseTo(1.5);
    expect(multiTouchPinchFactor(200, 100)).toBeCloseTo(0.5);
  });

  it("returns identity pinch factor for near-zero previous distance", () => {
    expect(multiTouchPinchFactor(0, 50)).toBe(1);
    expect(multiTouchPinchFactor(1e-9, 50)).toBe(1);
  });

  it("returns identity within the pan jitter deadzone", () => {
    const justInside = 1 + (MULTI_TOUCH_PINCH_MIN_RATIO - 1) * 0.5;
    expect(multiTouchPinchFactor(100, 100 * justInside)).toBe(1);
    expect(multiTouchPinchFactor(100, 100 / justInside)).toBe(1);
  });
});
