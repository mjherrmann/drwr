import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import {
  asConnectorId,
  asNodeId,
  computeTransformOverlayRect,
  createEmptyDocument,
  type ConnectorRecord,
  type Point,
  type RoutingContext,
} from "@drwr/core";

import { DEFAULT_CONNECTOR_STYLE } from "../config";
import {
  connectorRecord,
  makeDocument,
  makeNodeRegistry,
  routingContext,
  squareNode,
} from "../testUtils";
import {
  computeExitStubEnd,
  expandOrthogonal,
  expandSegment,
  expandSegmentCandidates,
  mergeCollinear,
  joiningAxis,
  orthogonalPath,
  paramToNextGridLine,
  polylineHasProperSelfIntersection,
  middleChainCrossesObstacles,
  inflateRect,
} from "./orthogonal";

const EPSILON = 1e-6;
const GRID = 16;

function ctx(source: Point, target: Point, waypoints: readonly Point[] = []): RoutingContext {
  const connector: ConnectorRecord = {
    id: asConnectorId("c1"),
    type: "default",
    source: { kind: "port" as const, nodeId: asNodeId("n1") },
    target: { kind: "port" as const, nodeId: asNodeId("n2") },
    routing: "orthogonal",
    waypoints,
    zIndex: 0,
    style: DEFAULT_CONNECTOR_STYLE,
  };
  return { connector, document: createEmptyDocument(), sourcePoint: source, targetPoint: target };
}

function segmentsAreAxisAligned(points: readonly Point[]): boolean {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const horizontal = Math.abs(a.y - b.y) < EPSILON;
    const vertical = Math.abs(a.x - b.x) < EPSILON;
    if (!horizontal && !vertical) return false;
  }
  return true;
}

function onGridLine(value: number, gridUnit: number): boolean {
  return Math.abs(value / gridUnit - Math.round(value / gridUnit)) < EPSILON;
}

function portedOrthogonalContext(waypoints: readonly Point[] = []): RoutingContext {
  const registry = makeNodeRegistry();
  const n1 = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
  const n2 = squareNode("n2", { x: 200, y: 0, width: 80, height: 80 });
  const connector = connectorRecord(
    { nodeId: asNodeId("n1"), portId: "east" },
    { nodeId: asNodeId("n2"), portId: "west" },
    "orthogonal",
    waypoints,
  );
  return routingContext(makeDocument([n1, n2], [connector]), registry, connector);
}

describe("joiningAxis / paramToNextGridLine", () => {
  it("treats H-then-V elbows as horizontal joins", () => {
    expect(joiningAxis({ x: 0, y: 0 }, { x: 40, y: 30 })).toBe("horizontal");
  });

  it("detects pure vertical joins", () => {
    expect(joiningAxis({ x: 10, y: 0 }, { x: 10, y: 40 })).toBe("vertical");
  });

  it("finds the next grid line at or beyond min length", () => {
    // origin 40, dir +1, min 20 → atMin 60 → next grid 64
    expect(paramToNextGridLine(40, 1, GRID, 20)).toBeCloseTo(24, 5);
  });
});

describe("computeExitStubEnd", () => {
  it("extends an axis-aligned normal one grid unit to the next vertical grid line", () => {
    const stub = computeExitStubEnd({ x: 80, y: 40 }, { x: 1, y: 0 }, GRID);
    expect(stub).not.toBeNull();
    expect(stub!.end).toEqual({ x: 96, y: 40 });
    expect(stub!.follow).toBe("vertical");
    expect(
      Math.hypot(stub!.end.x - 80, stub!.end.y - 40),
    ).toBeGreaterThanOrEqual(GRID - EPSILON);
  });

  it("stops at the nearest grid line after one grid unit, not a distant neighbor line", () => {
    // Diagonal NE; neighbor on a far horizontal line must not stretch the stub.
    const attachment = { x: 100, y: 20 };
    const normal = { x: -1, y: 1 };
    const stub = computeExitStubEnd(attachment, normal, GRID);
    expect(stub).not.toBeNull();
    expect(
      Math.hypot(stub!.end.x - attachment.x, stub!.end.y - attachment.y),
    ).toBeGreaterThanOrEqual(GRID - EPSILON);
    // Must land on a grid line in at least one axis, without leaping to y=48+.
    expect(
      onGridLine(stub!.end.x, GRID) || onGridLine(stub!.end.y, GRID),
    ).toBe(true);
    expect(
      Math.hypot(stub!.end.x - attachment.x, stub!.end.y - attachment.y),
    ).toBeLessThan(GRID * 2);
  });

  it("lands on a vertical grid line when that intersection is nearer", () => {
    const attachment = { x: 35, y: 100 };
    const normal = { x: 1, y: 0 };
    const stub = computeExitStubEnd(attachment, normal, GRID);
    expect(stub).not.toBeNull();
    expect(onGridLine(stub!.end.x, GRID)).toBe(true);
    expect(stub!.follow).toBe("vertical");
  });

  it("returns null for a non-positive grid unit or degenerate tangent", () => {
    expect(computeExitStubEnd({ x: 0, y: 0 }, { x: 1, y: 0 }, 0)).toBeNull();
    expect(
      computeExitStubEnd({ x: 0, y: 0 }, { x: 0, y: 0 }, GRID),
    ).toBeNull();
  });
});

function directionChanges(points: readonly Point[]): number {
  if (points.length < 3) return 0;
  let changes = 0;
  let prevAxis: "horizontal" | "vertical" | null = null;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const axis = Math.abs(a.y - b.y) < EPSILON ? "horizontal" : "vertical";
    if (prevAxis !== null && prevAxis !== axis) changes += 1;
    prevAxis = axis;
  }
  return changes;
}

describe("expandSegment", () => {
  it("prefers a single L that leaves along the preferred axis", () => {
    expect(
      expandSegment({ x: 96, y: 40 }, { x: 180, y: 80 }, "vertical", "horizontal"),
    ).toEqual([
      { x: 96, y: 40 },
      { x: 96, y: 80 },
      { x: 180, y: 80 },
    ]);
  });

  it("uses mid-Z only after both L candidates when inspecting candidate order", () => {
    const candidates = expandSegmentCandidates(
      { x: 160, y: 100 },
      { x: 120, y: 220 },
      "vertical",
      "vertical",
    );
    expect(candidates[0]).toEqual([
      { x: 160, y: 100 },
      { x: 160, y: 220 },
      { x: 120, y: 220 },
    ]);
    // Dominant dy → mid-X channel is the first Z after the two L shapes.
    expect(candidates[2]).toEqual([
      { x: 160, y: 100 },
      { x: 140, y: 100 },
      { x: 140, y: 220 },
      { x: 120, y: 220 },
    ]);
  });
});

describe("mergeCollinear", () => {
  it("collapses vertices on a shared horizontal run", () => {
    expect(
      mergeCollinear([
        { x: 80, y: 40 },
        { x: 96, y: 40 },
        { x: 176, y: 40 },
        { x: 200, y: 40 },
      ]),
    ).toEqual([
      { x: 80, y: 40 },
      { x: 200, y: 40 },
    ]);
  });
});

describe("orthogonal routing", () => {
  it("inserts an elbow so every segment is axis-aligned when stubs are skipped", () => {
    const path = orthogonalPath(ctx({ x: 0, y: 0 }, { x: 100, y: 60 }));
    expect(path.kind).toBe("polyline");
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
    expect(path.points[0]).toEqual({ x: 0, y: 0 });
    expect(path.points[path.points.length - 1]).toEqual({ x: 100, y: 60 });
  });

  it("keeps an already axis-aligned pair without adding an elbow", () => {
    expect(expandOrthogonal([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
  });

  it("routes through waypoints with axis-aligned segments when stubs are skipped", () => {
    const path = orthogonalPath(
      ctx({ x: 0, y: 0 }, { x: 200, y: 100 }, [{ x: 80, y: 40 }]),
    );
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
  });

  it("collapses aligned east/west stubs into a single horizontal run", () => {
    const path = orthogonalPath(portedOrthogonalContext());
    expect(path.points[0]).toEqual({ x: 80, y: 40 });
    expect(path.points[path.points.length - 1]).toEqual({ x: 200, y: 40 });
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
    // Same-row ports: one straight segment after merge (no stub micro-jogs).
    expect(path.points).toEqual([
      { x: 80, y: 40 },
      { x: 200, y: 40 },
    ]);
    expect(directionChanges(path.points)).toBe(0);
  });

  it("routes stubbed paths through waypoints with an axis-aligned middle chain", () => {
    const path = orthogonalPath(portedOrthogonalContext([{ x: 140, y: 100 }]));
    expect(path.points[0]).toEqual({ x: 80, y: 40 });
    expect(path.points[path.points.length - 1]).toEqual({ x: 200, y: 40 });
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
  });

  it("uses an L into a waypoint so the turn aligns with that knot", () => {
    const path = orthogonalPath(portedOrthogonalContext([{ x: 140, y: 100 }]));
    // East stub (96,40) → waypoint (140,100): leave vertical → L turns at y=100.
    expect(path.points[0]).toEqual({ x: 80, y: 40 });
    expect(path.points[1]).toEqual({ x: 96, y: 40 });
    expect(path.points[2]).toEqual({ x: 96, y: 100 });
    expect(path.points[3]).toEqual({ x: 140, y: 100 });
  });

  it("expands each waypoint span toward that waypoint, not the final stub", () => {
    const registry = makeNodeRegistry();
    const n1 = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const n2 = squareNode("n2", { x: 240, y: 200, width: 80, height: 80 });
    const waypoint = { x: 280, y: 40 };
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "orthogonal",
      [waypoint],
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
    // First span is stub (96,40) → waypoint (280,40): already aligned — no jog
    // toward the lower target. The waypoint remains on the path.
    expect(path.points).toContainEqual(waypoint);
    const wpIndex = path.points.findIndex(
      (p) => p.x === waypoint.x && p.y === waypoint.y,
    );
    expect(wpIndex).toBeGreaterThan(0);
    // Before the waypoint, every vertex stays at y=40 (route to the waypoint).
    for (let i = 0; i < wpIndex; i += 1) {
      expect(path.points[i]!.y).toBe(40);
    }
  });

  it("routes offset stubs with a single L when clear", () => {
    const registry = makeNodeRegistry();
    const n1 = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const n2 = squareNode("n2", { x: 200, y: 64, width: 80, height: 80 });
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "orthogonal",
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    expect(segmentsAreAxisAligned(path.points)).toBe(true);
    // Stub ends (96,40) and (176,104); leave vertical → one L; target stub
    // merges into the final horizontal run.
    expect(path.points).toEqual([
      { x: 80, y: 40 },
      { x: 96, y: 40 },
      { x: 96, y: 104 },
      { x: 200, y: 104 },
    ]);
  });

  it("does not hug the source stub when shapes are stacked vertically", () => {
    const registry = makeNodeRegistry();
    const n1 = squareNode("n1", { x: 40, y: 40, width: 120, height: 120 }, { type: "circle" });
    const n2 = squareNode("n2", { x: 40, y: 280, width: 110, height: 100 }, { type: "triangle" });
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "ne" },
      "orthogonal",
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    expect(polylineHasProperSelfIntersection(path.points)).toBe(false);
    expect(path.points[0]).toEqual(routing.sourcePoint);
    expect(path.points[path.points.length - 1]).toEqual(routing.targetPoint);
    // Mid-X at 152 would skim the padded triangle AABB — prefer a clear
    // alternate (vertical arrive into the target stub) instead of hugging x=176.
    expect(path.points.some((p, i) => {
      const next = path.points[i + 1];
      return next !== undefined && p.x === 176 && next.x === 176 && Math.abs(next.y - p.y) > 100;
    })).toBe(false);
  });

  it("routes around an intervening shape instead of letting an L cut through it", () => {
    const registry = makeNodeRegistry();
    // Triangle below → small square to the right of a large circle. A vertical-
    // then-horizontal L from north stub to west stub would run through the circle.
    const circle = squareNode("circle", { x: 40, y: 40, width: 160, height: 160 }, { type: "circle" });
    const source = squareNode("src", { x: 80, y: 240, width: 80, height: 70 }, { type: "triangle" });
    const target = squareNode("tgt", { x: 280, y: 60, width: 48, height: 40 }, { type: "triangle" });
    const connector = connectorRecord(
      { nodeId: asNodeId("src"), portId: "north" },
      { nodeId: asNodeId("tgt"), portId: "west" },
      "orthogonal",
    );
    const routing = routingContext(
      makeDocument([circle, source, target], [connector]),
      registry,
      connector,
    );
    const path = orthogonalPath(routing);
    const circleAabb = inflateRect(computeTransformOverlayRect(circle), 4);
    const middle = path.points.slice(1, -1);
    expect(middleChainCrossesObstacles(middle, [circleAabb])).toBe(false);
    expect(polylineHasProperSelfIntersection(path.points)).toBe(false);
    expect(path.points[0]).toEqual(routing.sourcePoint);
    expect(path.points[path.points.length - 1]).toEqual(routing.targetPoint);
  });

  it("avoids canvas-wide exterior loops when mid-X is blocked", () => {
    const registry = makeNodeRegistry();
    // North stub exits above the circle; mid-X would cut through the circle AABB,
    // so routing must fall back to a nearby exterior — not minX - (dy+16).
    const n1 = squareNode("n1", { x: 200, y: 40, width: 120, height: 120 }, { type: "circle" });
    const n2 = squareNode("n2", { x: 220, y: 280, width: 100, height: 90 }, { type: "triangle" });
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "north" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "orthogonal",
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    expect(polylineHasProperSelfIntersection(path.points)).toBe(false);
    const xs = path.points.map((p) => p.x);
    const minPathX = Math.min(...xs);
    const maxPathX = Math.max(...xs);
    // Span around x≈200–320; allow modest exterior pad, not a canvas-wide loop.
    expect(minPathX).toBeGreaterThan(200 - 160);
    expect(maxPathX - minPathX).toBeLessThan(280);
  });

  it("keeps the middle chain clear of the target when mid-X would cross it", () => {
    const registry = makeNodeRegistry();
    const n1 = squareNode("n1", { x: 40, y: 40, width: 120, height: 120 }, { type: "circle" });
    // Wide triangle so the aesthetic mid-X between east stubs falls inside AABB.
    const n2 = squareNode("n2", { x: 40, y: 280, width: 160, height: 100 }, { type: "triangle" });
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "east" },
      "orthogonal",
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    const targetAabb = inflateRect(computeTransformOverlayRect(n2), 4);
    // Reconstruct middle as everything between the stub ends (exclude stub legs).
    expect(path.points.length).toBeGreaterThanOrEqual(3);
    const middle = path.points.slice(1, -1);
    expect(middleChainCrossesObstacles(middle, [targetAabb])).toBe(false);
    expect(polylineHasProperSelfIntersection(path.points)).toBe(false);
    expect(path.points[0]).toEqual(routing.sourcePoint);
    expect(path.points[path.points.length - 1]).toEqual(routing.targetPoint);
  });

  it("does not self-intersect when a preferred L would cross a diagonal stub", () => {
    // SW-ish diagonal stub lands on a vertical grid line; V-then-H L folds
    // back so the horizontal leg crosses the stub. Mid-Z is preferred, but L
    // candidates must still be skippable in the search.
    const source = { x: 90, y: 90 };
    const stub = computeExitStubEnd(source, { x: -0.5, y: 1 }, GRID);
    expect(stub).not.toBeNull();
    expect(stub!.follow).toBe("vertical");
    const target = { x: 400, y: 94 };
    const candidates = expandSegmentCandidates(stub!.end, target, stub!.follow);
    const preferredL = candidates.find(
      (candidate) =>
        candidate.length === 3 &&
        Math.abs(candidate[1]!.x - stub!.end.x) < EPSILON &&
        Math.abs(candidate[1]!.y - target.y) < EPSILON,
    );
    expect(preferredL).toBeDefined();
    expect(polylineHasProperSelfIntersection([source, ...preferredL!])).toBe(true);

    const chosen = candidates.find(
      (candidate) => !polylineHasProperSelfIntersection([source, ...candidate]),
    );
    expect(chosen).toBeDefined();
    expect(polylineHasProperSelfIntersection([source, ...chosen!])).toBe(false);

    // End-to-end: circle → parallelogram must not self-cross.
    const registry = makeNodeRegistry();
    const n1 = squareNode("n1", { x: 40, y: 40, width: 120, height: 120 }, { type: "circle" });
    const n2 = squareNode(
      "n2",
      { x: 360, y: 160, width: 64, height: 48 },
      { type: "parallelogram" },
    );
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "south" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "orthogonal",
    );
    const routing = routingContext(makeDocument([n1, n2], [connector]), registry, connector);
    const path = orthogonalPath(routing);
    expect(polylineHasProperSelfIntersection(path.points)).toBe(false);
    expect(path.points[0]).toEqual(routing.sourcePoint);
    expect(path.points[path.points.length - 1]).toEqual(routing.targetPoint);
  });
});

describe("Property 1–2: orthogonal stub path correctness", () => {
  it(
    "endpoints are always attachments and middle chain is axis-aligned",
    () => {
      const point = fc.record({
        x: fc.integer({ min: -300, max: 300 }),
        y: fc.integer({ min: -300, max: 300 }),
      });
      fc.assert(
        fc.property(
          point,
          point,
          // Keep waypoint count low: DFS over ~20 candidates/span is exponential.
          fc.array(point, { maxLength: 2 }),
          (source, target, waypoints) => {
            const path = orthogonalPath(ctx(source, target, waypoints));
            expect(path.points[0]).toEqual(source);
            expect(path.points[path.points.length - 1]).toEqual(target);
            expect(segmentsAreAxisAligned(path.points)).toBe(true);
          },
        ),
        { numRuns: 50 },
      );
    },
    15_000,
  );

  it(
    "ported stubs keep attachment endpoints and never self-intersect",
    () => {
      const point = fc.record({
        x: fc.integer({ min: 100, max: 180 }),
        y: fc.integer({ min: -40, max: 120 }),
      });
      fc.assert(
        fc.property(fc.array(point, { maxLength: 2 }), (waypoints) => {
          const routing = portedOrthogonalContext(waypoints);
          const gridUnit = routing.document.grid.gridUnitPx;
          const path = orthogonalPath(routing);
          expect(path.points[0]).toEqual(routing.sourcePoint);
          expect(path.points[path.points.length - 1]).toEqual(routing.targetPoint);
          expect(segmentsAreAxisAligned(path.points)).toBe(true);
          expect(polylineHasProperSelfIntersection(path.points)).toBe(false);

          const sourceStub = computeExitStubEnd(
            routing.sourcePoint,
            { x: 1, y: 0 },
            gridUnit,
          );
          const targetStub = computeExitStubEnd(
            routing.targetPoint,
            { x: -1, y: 0 },
            gridUnit,
          );
          expect(sourceStub).not.toBeNull();
          expect(targetStub).not.toBeNull();
          expect(
            Math.hypot(
              sourceStub!.end.x - routing.sourcePoint.x,
              sourceStub!.end.y - routing.sourcePoint.y,
            ),
          ).toBeGreaterThanOrEqual(gridUnit - EPSILON);
          expect(
            Math.hypot(
              targetStub!.end.x - routing.targetPoint.x,
              targetStub!.end.y - routing.targetPoint.y,
            ),
          ).toBeGreaterThanOrEqual(gridUnit - EPSILON);
        }),
        { numRuns: 40 },
      );
    },
    15_000,
  );
});
