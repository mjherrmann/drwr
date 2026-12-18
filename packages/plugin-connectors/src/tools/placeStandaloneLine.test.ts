import { describe, expect, it } from "vitest";

import { MAJOR_GRID_INTERVAL, DiagramEngine, asConnectorId } from "@drwr/core";

import {
  buildPaletteStandaloneLine,
  diagonalLineEndpointsFromOrigin,
  standaloneLineMajorSpan,
} from "./placeStandaloneLine";

describe("placeStandaloneLine", () => {
  it("spans one major grid cell", () => {
    expect(standaloneLineMajorSpan(16)).toBe(MAJOR_GRID_INTERVAL * 16);
    expect(standaloneLineMajorSpan(0)).toBe(0);
  });

  it("places a bottom-left → top-right diagonal from origin", () => {
    const ends = diagonalLineEndpointsFromOrigin({ x: 10, y: 20 }, 96);
    expect(ends.source).toEqual({ kind: "free", position: { x: 10, y: 116 } });
    expect(ends.target).toEqual({ kind: "free", position: { x: 106, y: 20 } });
  });

  it("builds a free–free connector with session defaults", () => {
    const engine = new DiagramEngine();
    const doc = engine.documentStore.getDocument();
    const connector = buildPaletteStandaloneLine({
      id: asConnectorId("c1"),
      origin: { x: 0, y: 0 },
      gridUnit: 16,
      document: doc,
      defaults: { routing: "orthogonal", arrowEnd: "triangle", arrowStart: "none" },
    });
    expect(connector.source.kind).toBe("free");
    expect(connector.target.kind).toBe("free");
    expect(connector.routing).toBe("orthogonal");
    expect(connector.arrowStart).toBe("none");
    expect(connector.arrowEnd).toBe("triangle");
    expect(connector.waypoints).toEqual([]);
    const span = MAJOR_GRID_INTERVAL * 16;
    expect(connector.source).toEqual({
      kind: "free",
      position: { x: 0, y: span },
    });
    expect(connector.target).toEqual({
      kind: "free",
      position: { x: span, y: 0 },
    });
  });
});
