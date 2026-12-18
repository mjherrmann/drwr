import { describe, expect, it } from "vitest";

import { segmentIntersection } from "./segmentIntersection";

describe("segmentIntersection", () => {
  it("returns a proper crossing for transverse segments", () => {
    const hit = segmentIntersection(
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 10, y: 0 },
    );
    expect(hit.kind).toBe("proper");
    if (hit.kind !== "proper") return;
    expect(hit.point.x).toBeCloseTo(5);
    expect(hit.point.y).toBeCloseTo(5);
    expect(hit.t).toBeCloseTo(0.5);
    expect(hit.u).toBeCloseTo(0.5);
  });

  it("returns none when segments miss", () => {
    expect(
      segmentIntersection(
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ),
    ).toEqual({ kind: "none" });
  });

  it("returns none for endpoint-only touches", () => {
    expect(
      segmentIntersection(
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ),
    ).toEqual({ kind: "none" });
    expect(
      segmentIntersection(
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 0 },
        { x: 10, y: 0 },
      ),
    ).toEqual({ kind: "none" });
  });

  it("returns none for collinear overlap", () => {
    expect(
      segmentIntersection(
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 5, y: 0 },
        { x: 15, y: 0 },
      ),
    ).toEqual({ kind: "none" });
  });

  it("returns none for near-parallel segments", () => {
    expect(
      segmentIntersection(
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 0, y: 1e-12 },
        { x: 100, y: 2e-12 },
      ),
    ).toEqual({ kind: "none" });
  });
});
