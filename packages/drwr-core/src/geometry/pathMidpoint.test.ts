import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { labelAtPathMidpoint } from "./pathMidpoint";

describe("labelAtPathMidpoint", () => {
  it("returns null for an empty path", () => {
    expect(labelAtPathMidpoint([])).toBeNull();
  });

  it("returns the sole point for a degenerate path", () => {
    expect(labelAtPathMidpoint([{ x: 3, y: 4 }])).toEqual({ x: 3, y: 4 });
  });

  it("computes the arc-length midpoint of a multi-segment path", () => {
    const mid = labelAtPathMidpoint([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    expect(mid).toEqual({ x: 50, y: 0 });
  });

  it("walks multiple segments to the halfway point", () => {
    const mid = labelAtPathMidpoint([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(mid).toEqual({ x: 100, y: 0 });
  });

  it("falls back to the first point when total length is near zero", () => {
    expect(
      labelAtPathMidpoint([
        { x: 1, y: 2 },
        { x: 1, y: 2 },
      ]),
    ).toEqual({ x: 1, y: 2 });
  });
});

describe("Property 5: Connector label at path midpoint", () => {
  it("midpoint is defined for any polyline with at least one point", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.float(), fc.float()), { minLength: 1, maxLength: 8 }),
        (coords) => {
          const points = coords.map(([x, y]) => ({ x, y }));
          expect(labelAtPathMidpoint(points)).not.toBeNull();
        },
      ),
    );
  });
});
