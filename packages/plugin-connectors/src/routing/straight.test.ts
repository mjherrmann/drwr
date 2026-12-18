import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import {
  asConnectorId,
  asNodeId,
  createEmptyDocument,
  samplePolyline,
  type ConnectorRecord,
  type Point,
  type RoutingContext,
} from "@drwr/core";

import { DEFAULT_CONNECTOR_STYLE } from "../config";
import { straightPath } from "./straight";

function ctx(source: Point, target: Point, waypoints: readonly Point[] = []): RoutingContext {
  const connector: ConnectorRecord = {
    id: asConnectorId("c1"),
    type: "default",
    source: { kind: "port" as const, nodeId: asNodeId("n1") },
    target: { kind: "port" as const, nodeId: asNodeId("n2") },
    routing: "straight",
    waypoints,
    zIndex: 0,
    style: DEFAULT_CONNECTOR_STYLE,
  };
  return {
    connector,
    document: createEmptyDocument(),
    sourcePoint: source,
    targetPoint: target,
  };
}

/** Distance from `p` to the segment `[a, b]`. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function minDistanceToPolyline(p: Point, vertices: readonly Point[]): number {
  let min = Infinity;
  for (let i = 1; i < vertices.length; i += 1) {
    min = Math.min(min, distanceToSegment(p, vertices[i - 1]!, vertices[i]!));
  }
  return min;
}

describe("straight routing", () => {
  it("routes a polyline through source, waypoints, and target", () => {
    const source = { x: 0, y: 0 };
    const target = { x: 100, y: 40 };
    const waypoints = [{ x: 40, y: 60 }];
    const path = straightPath(ctx(source, target, waypoints));

    expect(path.kind).toBe("polyline");
    expect(path.points).toEqual([source, ...waypoints, target]);
    expect(path.points[0]).toEqual(source);
    expect(path.points[path.points.length - 1]).toEqual(target);
    expect(path.svgPath).toContain("M 0 0");
    expect(path.svgPath).toContain("L 100 40");
  });

  it("endpoints match the resolved port world positions", () => {
    const source = { x: 12, y: 34 };
    const target = { x: 210, y: -8 };
    const path = straightPath(ctx(source, target));
    expect(path.points[0]).toEqual(source);
    expect(path.points[path.points.length - 1]).toEqual(target);
  });
});

describe("Property 4: routing path correctness (straight)", () => {
  it("all samples lie on the source→waypoints→target polyline", () => {
    const point = fc.record({
      x: fc.integer({ min: -500, max: 500 }),
      y: fc.integer({ min: -500, max: 500 }),
    });
    fc.assert(
      fc.property(point, point, fc.array(point, { maxLength: 4 }), (source, target, waypoints) => {
        const path = straightPath(ctx(source, target, waypoints));
        const vertices = [source, ...waypoints, target];
        for (const sample of samplePolyline(path.points, 7)) {
          expect(minDistanceToPolyline(sample, vertices)).toBeLessThan(1e-6);
        }
      }),
      { numRuns: 50 },
    );
  });
});
