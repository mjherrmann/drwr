import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { getRotatedCorners, normalizeAngle, rectCenter, rotatePoint, unrotatePoint } from "./rotation";
import type { Point, Rect } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe("normalizeAngle", () => {
  it("maps any angle into [0, 360)", () => {
    fc.assert(
      fc.property(finite(-100000, 100000), (deg) => {
        const n = normalizeAngle(deg);
        return n >= 0 && n < 360;
      }),
    );
  });

  it("collapses full turns to 0", () => {
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(-360)).toBe(0);
    expect(normalizeAngle(720)).toBe(0);
    expect(Object.is(normalizeAngle(-360), 0)).toBe(true);
  });

  it("is congruent modulo 360", () => {
    fc.assert(
      fc.property(finite(-1000, 1000), fc.integer({ min: -5, max: 5 }), (deg, turns) => {
        expect(normalizeAngle(deg + turns * 360)).toBeCloseTo(normalizeAngle(deg), 6);
      }),
    );
  });
});

describe("rotatePoint / unrotatePoint", () => {
  it("unrotate inverts rotate", () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(-500, 500),
        finite(-500, 500),
        finite(-360, 360),
        (px, py, cx, cy, angle) => {
          const point: Point = { x: px, y: py };
          const pivot: Point = { x: cx, y: cy };
          const back = unrotatePoint(rotatePoint(point, pivot, angle), pivot, angle);
          expect(back.x).toBeCloseTo(point.x, 6);
          expect(back.y).toBeCloseTo(point.y, 6);
        },
      ),
    );
  });

  it("rotates 90deg clockwise in y-down space", () => {
    const r = rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, 90);
    expect(r.x).toBeCloseTo(0, 6);
    expect(r.y).toBeCloseTo(1, 6);
  });
});

describe("rectCenter / getRotatedCorners", () => {
  it("returns the geometric center", () => {
    const rect: Rect = { x: 10, y: 20, width: 40, height: 60 };
    expect(rectCenter(rect)).toEqual({ x: 30, y: 50 });
  });

  it("rotating by 0 yields the axis-aligned corners", () => {
    const rect: Rect = { x: 0, y: 0, width: 10, height: 20 };
    const corners = getRotatedCorners(rect, 0);
    expect(corners).toHaveLength(4);
    expect(corners[0]).toEqual({ x: 0, y: 0 });
    expect(corners[2]).toEqual({ x: 10, y: 20 });
  });
});
