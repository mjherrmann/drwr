import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  clampSideInset,
  evenSideParameters,
  MAX_SIDE_INSET,
} from "./connectorSideDistribute";

const TOLERANCE = 1e-9;

/** Property 1: Equal-gap placement including corner margins — Requirements 3.1–3.3, 3.5 */
describe("Property 1: Usable-span placement", () => {
  it("tabulated cases: sorted t in span, equal gaps including corners", () => {
    const cases: { n: number; inset: number }[] = [
      { n: 1, inset: 0 },
      { n: 1, inset: 0.1 },
      { n: 1, inset: 0.45 },
      { n: 2, inset: 0 },
      { n: 2, inset: 0.1 },
      { n: 2, inset: 0.45 },
      { n: 3, inset: 0.1 },
      { n: 5, inset: 0.2 },
      { n: 8, inset: 0 },
    ];

    for (const { n, inset } of cases) {
      const i = clampSideInset(inset);
      const ts = evenSideParameters(n, inset);
      const gap = (1 - 2 * i) / (n + 1);
      expect(ts).toHaveLength(n);

      for (let k = 0; k < ts.length; k++) {
        const t = ts[k]!;
        expect(t).toBeGreaterThanOrEqual(i + gap - TOLERANCE);
        expect(t).toBeLessThanOrEqual(1 - i - gap + TOLERANCE);
        if (k > 0) expect(t).toBeGreaterThanOrEqual(ts[k - 1]! - TOLERANCE);
      }

      expect(ts[0]! - i).toBeCloseTo(gap, 10);
      expect(1 - i - ts[n - 1]!).toBeCloseTo(gap, 10);
      for (let k = 0; k < n - 1; k++) {
        expect(ts[k + 1]! - ts[k]!).toBeCloseTo(gap, 10);
      }

      if (n === 1) {
        expect(ts[0]).toBeCloseTo(0.5, 10);
      }
    }
  });

  it("holds for random n ∈ [1,8] and inset ∈ [0, MAX_SIDE_INSET]", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.double({ min: 0, max: MAX_SIDE_INSET, noNaN: true, noDefaultInfinity: true }),
        (n, inset) => {
          const i = clampSideInset(inset);
          const ts = evenSideParameters(n, inset);
          const gap = (1 - 2 * i) / (n + 1);
          expect(ts).toHaveLength(n);

          expect(Math.abs(ts[0]! - i - gap) < TOLERANCE).toBe(true);
          expect(Math.abs(1 - i - ts[n - 1]! - gap) < TOLERANCE).toBe(true);
          for (let k = 0; k < n - 1; k++) {
            expect(Math.abs(ts[k + 1]! - ts[k]! - gap) < TOLERANCE).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("clamps out-of-range inset before placement", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.double({ min: -2, max: 2, noNaN: true, noDefaultInfinity: true }),
        (n, inset) => {
          const i = clampSideInset(inset);
          expect(i).toBeGreaterThanOrEqual(0);
          expect(i).toBeLessThanOrEqual(MAX_SIDE_INSET);
          const ts = evenSideParameters(n, inset);
          const gap = (1 - 2 * i) / (n + 1);
          expect(ts[0]).toBeGreaterThanOrEqual(i + gap - TOLERANCE);
          expect(ts[ts.length - 1]).toBeLessThanOrEqual(1 - i - gap + TOLERANCE);
        },
      ),
      { numRuns: 50 },
    );
  });
});
