import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { computeAlignmentSnap, computeNodeAlignmentSnap } from "./alignmentSnap";
import { snapNodeAabbTranslationDelta, snapScalar } from "./grid";
import { computeTransformOverlayRect } from "../render/transformOverlay";
import { createNodeRecord } from "../store/factories";
import { asNodeId, type Rect } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const TIE_EPS = 1e-9;

function aabb(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

function eligibleDeltas(
  subject: Rect,
  peers: readonly Rect[],
  gridUnit: number,
  thresholdWorld: number,
  axis: "x" | "y",
): { kind: "grid" | "center" | "edge"; delta: number; originGrid?: boolean }[] {
  const origin = axis === "x" ? subject.x : subject.y;
  const size = axis === "x" ? subject.width : subject.height;
  const far = origin + size;
  const center =
    axis === "x" ? subject.x + subject.width / 2 : subject.y + subject.height / 2;
  const out: { kind: "grid" | "center" | "edge"; delta: number; originGrid?: boolean }[] = [];
  if (gridUnit > 0) {
    // Origin grid is always eligible (every minor unit), unlike center.
    out.push({
      kind: "grid",
      delta: snapScalar(origin, gridUnit) - origin,
      originGrid: true,
    });
  }
  for (const peer of peers) {
    const peerCenter = axis === "x" ? peer.x + peer.width / 2 : peer.y + peer.height / 2;
    const peerMin = axis === "x" ? peer.x : peer.y;
    const peerMax = axis === "x" ? peer.x + peer.width : peer.y + peer.height;
    if (gridUnit > 0) {
      const onGrid =
        Math.abs(peerCenter / gridUnit - Math.round(peerCenter / gridUnit)) < TIE_EPS;
      if (onGrid) {
        out.push({ kind: "grid", delta: peerCenter - center });
        // Still fall through to edge candidates.
      } else {
        const delta = peerCenter - center;
        if (thresholdWorld > 0 && Math.abs(delta) <= thresholdWorld) {
          out.push({ kind: "center", delta });
        }
      }
    } else {
      const delta = peerCenter - center;
      if (thresholdWorld > 0 && Math.abs(delta) <= thresholdWorld) {
        out.push({ kind: "center", delta });
      }
    }
    // Edge candidates (nearest among all edges).
    const edgeDeltas = [
      peerMin - origin,
      peerMin - far,
      peerMax - origin,
      peerMax - far,
      peerMin - center,
      peerMax - center,
      peerCenter - origin,
      peerCenter - far,
    ];
    for (const eDelta of edgeDeltas) {
      if (thresholdWorld > 0 && Math.abs(eDelta) <= thresholdWorld) {
        out.push({ kind: "edge", delta: eDelta });
      }
    }
  }
  return out;
}

function expectedNearest(
  candidates: { kind: "grid" | "center" | "edge"; delta: number; originGrid?: boolean }[],
): number {
  const eligibleAlignments = candidates.filter((c) => c.kind === "center" || c.kind === "edge");
  const originGrids = candidates.filter((c) => c.kind === "grid" && c.originGrid === true);
  const otherGrids = candidates.filter((c) => c.kind === "grid" && c.originGrid !== true);

  const pick = (
    pool: { kind: "grid" | "center" | "edge"; delta: number }[],
  ): { kind: "grid" | "center" | "edge"; delta: number } | null => {
    if (pool.length === 0) return null;
    let best = pool[0]!;
    for (let i = 1; i < pool.length; i += 1) {
      const c = pool[i]!;
      const abs = Math.abs(c.delta);
      const bestAbs = Math.abs(best.delta);
      if (abs < bestAbs - TIE_EPS) {
        best = c;
      } else if (
        Math.abs(abs - bestAbs) <= TIE_EPS &&
        c.kind === "grid" &&
        best.kind !== "grid"
      ) {
        best = c;
      }
    }
    return best;
  };

  if (eligibleAlignments.length > 0) {
    const bestAlignment = pick(eligibleAlignments)!;
    const bestOrigin = pick(originGrids);
    if (
      bestOrigin !== null &&
      Math.abs(Math.abs(bestAlignment.delta) - Math.abs(bestOrigin.delta)) <= TIE_EPS
    ) {
      return bestOrigin.delta;
    }
    return pick([...eligibleAlignments, ...otherGrids])!.delta;
  }

  const bestGrid = pick([...originGrids, ...otherGrids]);
  return bestGrid?.delta ?? 0;
}

const rectArb = fc.record({
  x: finite(-200, 200),
  y: finite(-200, 200),
  width: finite(1, 120),
  height: finite(1, 120),
});

describe("Property 2: Nearest-wins per axis", () => {
  it("chooses minimal |delta| with grid-on-tie", () => {
    fc.assert(
      fc.property(
        rectArb,
        fc.array(rectArb, { maxLength: 5 }),
        fc.integer({ min: 1, max: 64 }),
        finite(0.1, 40),
        (subject, peers, gridUnit, thresholdWorld) => {
          const result = computeAlignmentSnap({
            subjectAabb: subject,
            peerAabbs: peers,
            gridUnit,
            thresholdWorld,
          });
          expect(result.dx).toBeCloseTo(
            expectedNearest(eligibleDeltas(subject, peers, gridUnit, thresholdWorld, "x")),
            9,
          );
          expect(result.dy).toBeCloseTo(
            expectedNearest(eligibleDeltas(subject, peers, gridUnit, thresholdWorld, "y")),
            9,
          );
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe("Property 3: Independent axes", () => {
  it("allows center X with grid Y", () => {
    const subject = aabb(5, 10, 40, 40);
    const peer = aabb(3, 200, 40, 40);
    const result = computeAlignmentSnap({
      subjectAabb: subject,
      peerAabbs: [peer],
      gridUnit: 16,
      thresholdWorld: 8,
    });
    expect(result.dx).toBe(-2);
    expect(result.dy).toBe(6);
    expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("center");
    expect(result.guides.find((g) => g.axis === "y")?.kind).toBe("grid");
  });
});

describe("Property 4: Grid-winning equivalence (single node move/place)", () => {
  it("matches snapNodeAabbTranslationDelta when both axes win grid", () => {
    fc.assert(
      fc.property(
        finite(-200, 200),
        finite(-200, 200),
        finite(1, 120),
        finite(1, 120),
        fc.integer({ min: 1, max: 64 }),
        (x, y, width, height, gridUnit) => {
          const subject = aabb(x, y, width, height);
          // Peers far away so centers never win
          const far = aabb(x + 10_000, y + 10_000, width, height);
          const thresholdWorld = gridUnit; // origin snap always within one unit
          const result = computeAlignmentSnap({
            subjectAabb: subject,
            peerAabbs: [far],
            gridUnit,
            thresholdWorld,
          });
          const node = createNodeRecord({
            id: asNodeId("n1"),
            type: "t",
            bounds: subject,
          });
          const legacy = snapNodeAabbTranslationDelta(node, gridUnit);
          expect(result.dx).toBeCloseTo(legacy.dx, 9);
          expect(result.dy).toBeCloseTo(legacy.dy, 9);
          expect(result.guides.find((g) => g.axis === "x")?.kind).toBe("grid");
          expect(result.guides.find((g) => g.axis === "y")?.kind).toBe("grid");
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe("Property 5: Center coincidence", () => {
  it("aligns subject and peer centers on winning center axes", () => {
    fc.assert(
      fc.property(
        rectArb,
        rectArb,
        finite(1, 80),
        (subject, peer, thresholdWorld) => {
          const result = computeAlignmentSnap({
            subjectAabb: subject,
            peerAabbs: [peer],
            gridUnit: 0,
            thresholdWorld,
          });
          const subjectCx = subject.x + subject.width / 2;
          const subjectCy = subject.y + subject.height / 2;
          const peerCx = peer.x + peer.width / 2;
          const peerCy = peer.y + peer.height / 2;
          if (result.guides.some((g) => g.axis === "x" && g.kind === "center")) {
            expect(subjectCx + result.dx).toBeCloseTo(peerCx, 9);
          }
          if (result.guides.some((g) => g.axis === "y" && g.kind === "center")) {
            expect(subjectCy + result.dy).toBeCloseTo(peerCy, 9);
          }
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe("Property 7: Peer exclusion", () => {
  it("excluding selected nodes equals removing them from the document", () => {
    fc.assert(
      fc.property(
        fc.array(rectArb, { minLength: 2, maxLength: 5 }),
        rectArb,
        fc.integer({ min: 1, max: 64 }),
        finite(0.1, 40),
        (peerRects, subjectAabb, gridUnit, thresholdWorld) => {
          const nodes = peerRects.map((bounds, i) =>
            createNodeRecord({
              id: asNodeId(`n${i}`),
              type: "t",
              bounds,
            }),
          );

          const excludeCount = 1 + Math.floor((nodes.length - 1) / 2);
          const excludeNodeIds = new Set(nodes.slice(0, excludeCount).map((n) => n.id));

          const withExclude = computeNodeAlignmentSnap({
            subjectAabb,
            documentNodes: nodes,
            excludeNodeIds,
            gridUnit,
            thresholdWorld,
          });
          const filtered = nodes.filter((n) => !excludeNodeIds.has(n.id));
          const withoutExcluded = computeNodeAlignmentSnap({
            subjectAabb,
            documentNodes: filtered,
            excludeNodeIds: new Set(),
            gridUnit,
            thresholdWorld,
          });

          expect(withExclude.dx).toBeCloseTo(withoutExcluded.dx, 9);
          expect(withExclude.dy).toBeCloseTo(withoutExcluded.dy, 9);
          expect(withExclude.guides).toEqual(withoutExcluded.guides);

          for (const g of withExclude.guides.filter((guide) => guide.kind === "center")) {
            const keptMatch = filtered.some((n) => {
              const r = computeTransformOverlayRect(n);
              const c = g.axis === "x" ? r.x + r.width / 2 : r.y + r.height / 2;
              return Math.abs(c - g.position) <= 1e-9;
            });
            expect(keptMatch).toBe(true);
          }
        },
      ),
      { numRuns: 80 },
    );
  });
});
