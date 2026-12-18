import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { snapAngleToStep, snapNodeAabbTranslationDelta, snapPoint } from "./grid";
import { createNodeRecord } from "../store/factories";
import { asNodeId } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

/** Steps that evenly divide 360, so `normalizeAngle` never breaks the multiple-of-step invariant. */
const STEP_DIVISORS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 18, 20, 24, 30, 36, 45, 60, 72, 90, 120, 180];

describe("Property 7: AABB snap backward compatibility", () => {
  it("delta equals snapPoint(bounds origin) - bounds origin for identity transforms", () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(1, 300),
        finite(1, 300),
        fc.integer({ min: 1, max: 64 }),
        (x, y, width, height, gridUnit) => {
          const n = createNodeRecord({
            id: asNodeId("n1"),
            type: "t",
            bounds: { x, y, width, height },
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
          });
          const { dx, dy } = snapNodeAabbTranslationDelta(n, gridUnit);
          const snapped = snapPoint({ x, y }, gridUnit);
          expect(dx).toBeCloseTo(snapped.x - x, 6);
          expect(dy).toBeCloseTo(snapped.y - y, 6);
        },
      ),
    );
  });
});

describe("Property 10: Rotation step snap", () => {
  it("yields a multiple of the step within [0, 360)", () => {
    fc.assert(
      fc.property(finite(-10000, 10000), fc.constantFrom(...STEP_DIVISORS), (angle, step) => {
        const result = snapAngleToStep(angle, step);
        expect(result).toBeGreaterThanOrEqual(0);
        expect(result).toBeLessThan(360);
        expect(result % step).toBe(0);
      }),
    );
  });
});
