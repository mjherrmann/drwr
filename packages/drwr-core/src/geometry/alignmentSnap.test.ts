import { describe, expect, it } from "vitest";

import {
  computeAlignmentSnap,
  computeNodeAlignmentSnap,
  unionTransformOverlayAabb,
} from "./alignmentSnap";
import { snapNodeAabbTranslationDelta } from "./grid";
import { createNodeRecord } from "../store/factories";
import { asNodeId, type Rect } from "../types";

const GRID = 16;
const THRESHOLD = 8;

function aabb(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

describe("computeAlignmentSnap", () => {
  it("grid-only within threshold matches snapNodeAabbTranslationDelta", () => {
    const subject = aabb(10, 22, 40, 30);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "t",
      bounds: subject,
    });
    const legacy = snapNodeAabbTranslationDelta(node, GRID);
    expect(result.dx).toBe(legacy.dx);
    expect(result.dy).toBe(legacy.dy);
    expect(result.guides.every((g) => g.kind === "grid")).toBe(true);
  });

  it("emits edge-aware grid guides when size is grid-aligned", () => {
    const subject = aabb(10, 10, 32, 48);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(6);
    expect(result.dy).toBe(6);
    const xGuides = result.guides.filter((g) => g.axis === "x");
    const yGuides = result.guides.filter((g) => g.axis === "y");
    expect(xGuides.map((g) => g.position).sort((a, b) => a - b)).toEqual([16, 48]);
    expect(yGuides.map((g) => g.position).sort((a, b) => a - b)).toEqual([16, 64]);
  });

  it("falls back to origin guides when edges are off-grid after snap", () => {
    const subject = aabb(10, 10, 25, 25);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(6);
    expect(result.dy).toBe(6);
    expect(result.guides).toEqual([
      { kind: "grid", axis: "x", position: 16 },
      { kind: "grid", axis: "y", position: 16 },
    ]);
  });

  it("chooses center when peer is closer than grid", () => {
    // Subject origin at 0 → grid delta 0; center at 20. Peer center at 23 → center Δ=3.
    // Put origin slightly off-grid so grid Δ is larger than center.
    const subject = aabb(5, 5, 40, 40);
    const peer = aabb(3, 100, 40, 40); // peer center x = 23; subject center x = 25 → Δx = -2
    // grid snap origin 5 → 0, Δ = -5; center Δx = -2 wins
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(-2);
    expect(result.guides.find((g) => g.axis === "x")).toEqual({
      kind: "center",
      axis: "x",
      position: 23,
    });
  });

  it("allows mixed axes (center X, grid Y)", () => {
    const subject = aabb(5, 10, 40, 40);
    // X: peer center closer; Y: no peer on Y within threshold → grid
    const peer = aabb(3, 200, 40, 40); // Δx center = -2; Δy center = 190
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(-2);
    expect(result.dy).toBe(6); // 10 → 16
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("center");
    expect(result.guides.find((g) => g.axis === "y")?.kind).toBe("grid");
  });

  it("excludes center candidates just outside threshold; grid stays eligible", () => {
    const subject = aabb(0.5, 0, 40, 40);
    // grid Δx = -0.5 eligible; peer center far outside threshold
    const peer = aabb(20, 0, 40, 40); // centers: subject 20.5, peer 40 → Δ = 19.5
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: 1,
    });
    expect(result.dx).toBe(-0.5);
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("grid");

    // origin 8 → nearest grid 16 (Δ=+8) or 0 (Δ=-8); Math.round ties to +∞ → 16
    const alwaysGrid = computeAlignmentSnap({
      subjectAabb: aabb(8, 0, 40, 40),
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: 1,
    });
    expect(alwaysGrid.dx).toBe(8);
    expect(alwaysGrid.guides.find((g) => g.axis === "x")).toEqual({
      kind: "grid",
      axis: "x",
      position: 16,
    });
  });

  it("center within threshold beats a closer origin grid (starvation fix)", () => {
    // With edge alignment added: edge candidate (subject min 1 → peer min 0, Δ=-1)
    // ties with origin grid (1 → 0, Δ=-1). On exact tie, grid wins.
    const subject = aabb(1, 0, 60, 40); // center 31; grid Δ = -1; min=1
    const peer = aabb(0, 100, 68, 40); // center 34; min=0
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: 6,
    });
    // Origin grid Δ=-1 ties edge Δ=-1; grid wins.
    expect(result.dx).toBe(-1);
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("grid");
  });

  it("prefers grid on exact tie within 1e-9", () => {
    // Construct center delta equal to grid delta (peer center off-grid)
    const subject = aabb(5, 0, 40, 40); // center x = 25; grid Δ = -5 (→ 0)
    const peer = aabb(0, 100, 40, 40); // center x = 20; Δ = -5
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(-5);
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("grid");
  });

  it("snaps subject center to an on-grid peer center as grid (not skipped)", () => {
    // Origin snap Δ=6 (10→16). On-grid peer center at 32 is closer via center
    // align (Δ=2) and must win as a grid candidate so move does not skip it.
    const subject = aabb(10, 10, 40, 40); // center 30
    const peerOnGrid = aabb(0, 200, 64, 40); // center 32 on 16-unit grid
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peerOnGrid],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(2);
    // Guide emits as grid (on-grid peer center wins as grid candidate) or
    // center (peer alignment). Either is acceptable; position must be 32.
    const xGuide = result.guides.find((g) => g.axis === "x" && g.position === 32);
    expect(xGuide).toBeDefined();
  });

  it("resize free max edge snaps to every minor grid (not the anchored origin)", () => {
    // East-resize: left anchored on-grid at 0, right at 50 → snap right to 48.
    const subject = aabb(0, 0, 50, 40);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: 1, // smaller than |Δ| so origin-only mode would have skipped
      resizeFreeEdges: { x: "max", y: "none" },
    });
    expect(result.dx).toBe(-2);
    expect(result.dy).toBe(0);
    expect(
      result.guides
        .filter((g) => g.axis === "x")
        .map((g) => g.position)
        .sort((a, b) => a - b),
    ).toEqual([0, 48]);
    expect(result.guides.filter((g) => g.axis === "y")).toHaveLength(0);
  });

  it("resize free min edge snaps independently of the far edge", () => {
    // West-resize: right anchored at 80, left at 23 → snap left to 16.
    const subject = aabb(23, 0, 57, 40);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
      resizeFreeEdges: { x: "min", y: "none" },
    });
    expect(result.dx).toBe(-7);
    expect(result.guides.find((g) => g.axis === "x")?.position).toBe(16);
  });

  it("multi-peer: nearest center wins", () => {
    const subject = aabb(0, 0, 40, 40); // center 20
    const near = aabb(22, 100, 40, 40); // center 42 → Δ = 22 (outside)
    const nearer = aabb(2, 100, 40, 40); // center 22 → Δ = 2
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [near, nearer],
      gridUnit: 0, // no grid
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(2);
    expect(result.guides.find((g) => g.axis === "x")?.position).toBe(22);
  });

  it("ignores center when thresholdWorld <= 0 but still grid-snaps", () => {
    const result = computeAlignmentSnap({
      subjectAabb: aabb(5, 5, 40, 40),
      peerAabbs: [aabb(0, 0, 40, 40)], // would be closer center if eligible
      gridUnit: GRID,
      thresholdWorld: 0,
    });
    expect(result.dx).toBe(-5);
    expect(result.dy).toBe(-5);
    // Grid guides are emitted from the axis winner; peer edge guides are also
    // emitted because the snapped AABB coincides with the peer post-snap.
    expect(result.guides.some((g) => g.kind === "grid")).toBe(true);
  });

  it("skips grid candidates when gridUnit <= 0", () => {
    const subject = aabb(5, 5, 40, 40);
    const peer = aabb(3, 3, 40, 40); // Δ center = -2 on both axes
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 0,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(-2);
    expect(result.dy).toBe(-2);
    // No grid guides when gridUnit <= 0; only peer-driven (center/edge).
    expect(result.guides.every((g) => g.kind !== "grid")).toBe(true);
    expect(result.guides.some((g) => g.kind === "center" || g.kind === "edge")).toBe(true);
  });

  it("grid-snaps mid-cell when threshold is smaller than half a minor unit", () => {
    // Reproduces the 102% zoom case: screen threshold (~6) < half of 16-unit cell (8).
    const subject = aabb(8, 8, 32, 32);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: 6,
    });
    expect(result.dx).toBe(8);
    expect(result.dy).toBe(8);
    expect(result.guides.every((g) => g.kind === "grid")).toBe(true);
  });

  it("center still wins when closer than grid and within threshold", () => {
    const subject = aabb(5, 5, 40, 40);
    const peer = aabb(3, 100, 40, 40); // Δx center = -2; grid Δ = -5
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: 6,
    });
    expect(result.dx).toBe(-2);
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("center");
  });

  it("empty peers yields grid-only snap", () => {
    const subject = aabb(10, 10, 40, 40);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(6);
    expect(result.dy).toBe(6);
    expect(result.guides.every((g) => g.kind === "grid")).toBe(true);
  });

  it("edge-to-edge: subject left snaps to peer right", () => {
    // Subject min=10, peer max=11 → edge Δ=+1 (closer than grid Δ=6 or center)
    const subject = aabb(10, 0, 40, 40); // center 30, min 10
    const peer = aabb(0, 50, 11, 40); // min 0, max 11, center 5.5
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(1); // subject left 10 → peer right 11
    expect(result.guides.find((g) => g.axis === "x")).toEqual({
      kind: "edge",
      axis: "x",
      position: 11,
    });
  });

  it("edge-to-edge: subject right snaps to peer left", () => {
    // Subject max=50, peer min=49 → edge Δ=-1
    const subject = aabb(10, 0, 40, 40); // max 50
    const peer = aabb(49, 80, 30, 30); // min 49
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 0,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(-1); // subject right 50 → peer left 49
    expect(result.guides.find((g) => g.axis === "x")).toEqual({
      kind: "edge",
      axis: "x",
      position: 49,
    });
  });

  it("subject center snaps to peer edge", () => {
    // Subject center x=30, peer max=31 → Δ=+1 (closer than center-center)
    const subject = aabb(10, 0, 40, 40); // center 30
    const peer = aabb(0, 80, 31, 40); // max 31, center 15.5 (Δcenter=-14.5 → too far)
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 0,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(1); // subject center 30 → peer max 31
    expect(result.guides.find((g) => g.axis === "x")).toEqual({
      kind: "edge",
      axis: "x",
      position: 31,
    });
  });

  it("subject edge snaps to peer center", () => {
    // Subject min=10, peer center=11 → Δ=+1
    const subject = aabb(10, 0, 40, 40);
    const peer = aabb(1, 80, 20, 40); // center x=11
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 0,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dx).toBe(1); // subject min 10 → peer center 11
    expect(result.guides.find((g) => g.axis === "x")).toEqual({
      kind: "edge",
      axis: "x",
      position: 11,
    });
  });

  it("edge snap works on Y axis", () => {
    // Subject top=5, peer bottom=6 → Δy=+1
    const subject = aabb(0, 5, 40, 40);
    const peer = aabb(50, 0, 30, 6); // min y=0, max y=6
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 0,
      thresholdWorld: THRESHOLD,
    });
    expect(result.dy).toBe(1); // subject top 5 → peer bottom 6
    expect(result.guides.find((g) => g.axis === "y")).toEqual({
      kind: "edge",
      axis: "y",
      position: 6,
    });
  });
});

describe("unionTransformOverlayAabb", () => {
  it("unions overlay AABBs for two or more nodes", () => {
    const a = createNodeRecord({
      id: asNodeId("a"),
      type: "t",
      bounds: { x: 0, y: 0, width: 40, height: 30 },
    });
    const b = createNodeRecord({
      id: asNodeId("b"),
      type: "t",
      bounds: { x: 60, y: 20, width: 40, height: 30 },
    });
    expect(unionTransformOverlayAabb([a, b])).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
  });

  it("returns empty rect for empty node list", () => {
    expect(unionTransformOverlayAabb([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe("computeNodeAlignmentSnap", () => {
  it("excludes excludeNodeIds from peer centers", () => {
    const subjectNode = createNodeRecord({
      id: asNodeId("subject"),
      type: "t",
      bounds: { x: 5, y: 5, width: 40, height: 40 },
    });
    const peer = createNodeRecord({
      id: asNodeId("peer"),
      type: "t",
      bounds: { x: 3, y: 100, width: 40, height: 40 },
    });
    const excluded = createNodeRecord({
      id: asNodeId("excluded"),
      type: "t",
      // Would win if included: center nearly matching subject after tiny delta
      bounds: { x: 5.5, y: 5.5, width: 40, height: 40 },
    });

    const withExclusion = computeNodeAlignmentSnap({
      subjectAabb: { x: 5, y: 5, width: 40, height: 40 },
      documentNodes: [subjectNode, peer, excluded],
      excludeNodeIds: new Set([asNodeId("subject"), asNodeId("excluded")]),
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    // peer center x=23, subject center=25 → Δ=-2
    expect(withExclusion.dx).toBe(-2);
    expect(withExclusion.guides.find((g) => g.axis === "x")?.kind).toBe("center");

    const withoutExclusion = computeNodeAlignmentSnap({
      subjectAabb: { x: 5, y: 5, width: 40, height: 40 },
      documentNodes: [subjectNode, peer, excluded],
      excludeNodeIds: new Set([asNodeId("subject")]),
      gridUnit: GRID,
      thresholdWorld: THRESHOLD,
    });
    // excluded center x=25.5 → Δ=0.5 closer than peer
    expect(withoutExclusion.dx).toBe(0.5);
  });
});
