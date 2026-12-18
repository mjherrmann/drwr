import { describe, expect, it } from "vitest";

import {
  FLAT_TOP_START_ANGLE,
  regularPolygonVertices,
} from "./regularPolygon";

describe("regularPolygonVertices", () => {
  it("returns the requested number of vertices", () => {
    expect(regularPolygonVertices(100, 100, 5)).toHaveLength(5);
    expect(regularPolygonVertices(100, 100, 6)).toHaveLength(6);
    expect(regularPolygonVertices(100, 100, 8)).toHaveLength(8);
  });

  it("places a point-top vertex at the top center by default", () => {
    const [top] = regularPolygonVertices(100, 80, 5);
    expect(top!.x).toBeCloseTo(50, 6);
    expect(top!.y).toBeCloseTo(0, 6);
  });

  it("flat-top hexagon has a horizontal top edge", () => {
    const verts = regularPolygonVertices(100, 100, 6, FLAT_TOP_START_ANGLE(6));
    const topYs = verts.map((v) => v.y);
    const minY = Math.min(...topYs);
    const onTop = verts.filter((v) => Math.abs(v.y - minY) < 1e-9);
    expect(onTop).toHaveLength(2);
    expect(onTop[0]!.y).toBeCloseTo(onTop[1]!.y, 6);
  });

  it("flat-top octagon has a horizontal top edge", () => {
    const verts = regularPolygonVertices(100, 100, 8, FLAT_TOP_START_ANGLE(8));
    const minY = Math.min(...verts.map((v) => v.y));
    const onTop = verts.filter((v) => Math.abs(v.y - minY) < 1e-9);
    expect(onTop).toHaveLength(2);
  });
});
