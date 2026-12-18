import { describe, expect, it } from "vitest";

import {
  normalizeSelectionRect,
  rectsIntersect,
  segmentIntersectsRect,
} from "./rectHitTest";

describe("normalizeSelectionRect", () => {
  it("normalizes negative-width drags to positive dimensions", () => {
    expect(normalizeSelectionRect({ x: 10, y: 20 }, { x: 30, y: 50 })).toEqual({
      x: 10,
      y: 20,
      width: 20,
      height: 30,
    });
    expect(normalizeSelectionRect({ x: 30, y: 50 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 20,
      height: 30,
    });
  });

  it("allows zero-area rectangles", () => {
    expect(normalizeSelectionRect({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({
      x: 5,
      y: 5,
      width: 0,
      height: 0,
    });
  });
});

describe("rectsIntersect", () => {
  it("detects overlapping rectangles", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    const b = { x: 5, y: 5, width: 10, height: 10 };
    expect(rectsIntersect(a, b)).toBe(true);
  });

  it("treats touching edges as intersection", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    const b = { x: 10, y: 0, width: 5, height: 5 };
    expect(rectsIntersect(a, b)).toBe(true);
  });

  it("returns false for disjoint rectangles", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    const b = { x: 20, y: 20, width: 5, height: 5 };
    expect(rectsIntersect(a, b)).toBe(false);
  });
});

describe("segmentIntersectsRect", () => {
  const rect = { x: 0, y: 0, width: 100, height: 100 };

  it("detects horizontal segments crossing the rect", () => {
    expect(segmentIntersectsRect({ x: -10, y: 50 }, { x: 110, y: 50 }, rect)).toBe(true);
  });

  it("detects vertical segments crossing the rect", () => {
    expect(segmentIntersectsRect({ x: 50, y: -10 }, { x: 50, y: 110 }, rect)).toBe(true);
  });

  it("detects diagonal segments crossing the rect", () => {
    expect(segmentIntersectsRect({ x: -20, y: -20 }, { x: 120, y: 120 }, rect)).toBe(true);
  });

  it("returns false when the segment misses the rect", () => {
    expect(segmentIntersectsRect({ x: -10, y: -10 }, { x: -1, y: -1 }, rect)).toBe(false);
  });
});
