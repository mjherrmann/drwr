import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { getTransformedCorners, pointInRect } from "../geometry";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";
import { computeTransformOverlayRect } from "./transformOverlay";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const ENCLOSURE_EPSILON = 1e-6;

function pointEnclosedByRect(point: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }): boolean {
  return (
    point.x >= rect.x - ENCLOSURE_EPSILON &&
    point.x <= rect.x + rect.width + ENCLOSURE_EPSILON &&
    point.y >= rect.y - ENCLOSURE_EPSILON &&
    point.y <= rect.y + rect.height + ENCLOSURE_EPSILON
  );
}

function node(overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "platform.testRect",
    bounds: { x: 10, y: 20, width: 40, height: 30 },
    ...overrides,
  });
}

describe("computeTransformOverlayRect", () => {
  it("equals Base_Bounds for unrotated unscaled nodes", () => {
    const n = node({ bounds: { x: 12.5, y: -3.25, width: 80, height: 50 } });
    expect(computeTransformOverlayRect(n)).toEqual(n.bounds);
  });

  it("handles positive, negative, and fractional coordinates", () => {
    const n = node({
      bounds: { x: -7.5, y: 13.25, width: 33.5, height: 22.75 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    });
    expect(computeTransformOverlayRect(n)).toEqual(n.bounds);
  });

  it("encloses a 45° rotated rectangle", () => {
    const n = node({
      bounds: { x: 0, y: 0, width: 40, height: 30 },
      rotation: 45,
    });
    const rect = computeTransformOverlayRect(n);
    const corners = getTransformedCorners(n);
    for (const corner of corners) {
      expect(pointInRect(corner, rect)).toBe(true);
    }
    expect(rect.width).toBeGreaterThan(n.bounds.width);
    expect(rect.height).toBeGreaterThan(n.bounds.height);
  });

  it("encloses a scaled node", () => {
    const n = node({
      bounds: { x: 5, y: 10, width: 40, height: 30 },
      scaleX: 2,
      scaleY: 1.5,
    });
    const rect = computeTransformOverlayRect(n);
    for (const corner of getTransformedCorners(n)) {
      expect(pointInRect(corner, rect)).toBe(true);
    }
  });

  it("encloses a rotated and scaled node", () => {
    const n = node({
      bounds: { x: -12, y: 8, width: 50, height: 20 },
      rotation: 30,
      scaleX: 1.4,
      scaleY: 0.75,
    });
    const rect = computeTransformOverlayRect(n);
    for (const corner of getTransformedCorners(n)) {
      expect(pointInRect(corner, rect)).toBe(true);
    }
  });
});

describe("Property 1: Transform overlay AABB enclosure", () => {
  it("encloses all transformed corners and degenerates to Base_Bounds when identity transform", () => {
    fc.assert(
      fc.property(
        finite(-200, 200),
        finite(-200, 200),
        finite(1, 200),
        finite(1, 200),
        finite(0, 359),
        finite(0.2, 4),
        finite(0.2, 4),
        (x, y, width, height, rotation, scaleX, scaleY) => {
          const n = node({
            bounds: { x, y, width, height },
            rotation,
            scaleX,
            scaleY,
          });
          const rect = computeTransformOverlayRect(n);
          for (const corner of getTransformedCorners(n)) {
            expect(pointEnclosedByRect(corner, rect)).toBe(true);
          }
          if (
            Math.abs(rotation) < 1e-9 &&
            Math.abs(scaleX - 1) < 1e-9 &&
            Math.abs(scaleY - 1) < 1e-9
          ) {
            expect(rect).toEqual(n.bounds);
          }
        },
      ),
    );
  });
});

describe("Property 2: Plugin-independent overlay geometry", () => {
  it("yields identical rects for nodes with the same transform but different type", () => {
    fc.assert(
      fc.property(
        finite(-100, 100),
        finite(-100, 100),
        finite(1, 120),
        finite(1, 120),
        finite(0, 359),
        finite(0.2, 3),
        finite(0.2, 3),
        fc.string({ minLength: 1, maxLength: 24 }),
        fc.string({ minLength: 1, maxLength: 24 }),
        (x, y, width, height, rotation, scaleX, scaleY, typeA, typeB) => {
          const shared = {
            bounds: { x, y, width, height },
            rotation,
            scaleX,
            scaleY,
          };
          const a = node({ ...shared, type: typeA });
          const b = node({ ...shared, type: typeB });
          expect(computeTransformOverlayRect(a)).toEqual(computeTransformOverlayRect(b));
        },
      ),
    );
  });
});
