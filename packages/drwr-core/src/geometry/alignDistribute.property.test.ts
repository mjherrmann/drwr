import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord, type Rect } from "../types";
import {
  computeAlignDistributeMoves,
  visualAabb,
  type AlignDistributeMove,
  type AlignDistributeOp,
} from "./alignDistribute";

const TOLERANCE = 1e-6;
const TYPE = "basic.square";

const ALIGN_OPS: readonly AlignDistributeOp[] = [
  "alignLeft",
  "alignCenterX",
  "alignRight",
  "alignTop",
  "alignCenterY",
  "alignBottom",
];

const ALL_OPS: readonly AlignDistributeOp[] = [
  ...ALIGN_OPS,
  "distributeHorizontal",
  "distributeVertical",
];

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function nodeFrom(
  id: string,
  bounds: Rect,
  rotation = 0,
  scaleX = 1,
  scaleY = 1,
): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: TYPE,
    bounds,
    rotation,
    scaleX,
    scaleY,
  });
}

function applyMoves(
  nodes: readonly NodeRecord[],
  moves: readonly AlignDistributeMove[],
): NodeRecord[] {
  const byId = new Map(moves.map((m) => [m.nodeId, m] as const));
  return nodes.map((n) => {
    const move = byId.get(n.id);
    return move === undefined ? n : { ...n, bounds: move.nextBounds };
  });
}

function centerX(r: Rect): number {
  return r.x + r.width / 2;
}

function centerY(r: Rect): number {
  return r.y + r.height / 2;
}

function sortByCenter(nodes: readonly NodeRecord[], axis: "x" | "y"): NodeRecord[] {
  return [...nodes].sort((a, b) => {
    const aa = visualAabb(a);
    const bb = visualAabb(b);
    const ca = axis === "x" ? centerX(aa) : centerY(aa);
    const cb = axis === "x" ? centerX(bb) : centerY(bb);
    if (ca !== cb) return ca - cb;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

function adjacentGaps(aabbs: readonly Rect[], axis: "x" | "y"): number[] {
  const gaps: number[] = [];
  for (let i = 0; i < aabbs.length - 1; i += 1) {
    const a = aabbs[i]!;
    const b = aabbs[i + 1]!;
    if (axis === "x") {
      gaps.push(b.x - (a.x + a.width));
    } else {
      gaps.push(b.y - (a.y + a.height));
    }
  }
  return gaps;
}

const poseArb = fc.record({
  x: finite(-200, 200),
  y: finite(-200, 200),
  width: finite(10, 120),
  height: finite(10, 120),
  rotation: finite(-180, 180),
  scaleX: finite(0.5, 2),
  scaleY: finite(0.5, 2),
});

describe("Property 7: Translation invariance of visual AABB", () => {
  it("translating bounds by (dx, dy) translates visualAabb by (dx, dy)", () => {
    fc.assert(
      fc.property(poseArb, finite(-80, 80), finite(-80, 80), (pose, dx, dy) => {
        const base = nodeFrom("n", {
          x: pose.x,
          y: pose.y,
          width: pose.width,
          height: pose.height,
        }, pose.rotation, pose.scaleX, pose.scaleY);
        const moved = {
          ...base,
          bounds: {
            ...base.bounds,
            x: base.bounds.x + dx,
            y: base.bounds.y + dy,
          },
        };
        const before = visualAabb(base);
        const after = visualAabb(moved);
        expect(after.x).toBeCloseTo(before.x + dx, 6);
        expect(after.y).toBeCloseTo(before.y + dy, 6);
        expect(after.width).toBeCloseTo(before.width, 6);
        expect(after.height).toBeCloseTo(before.height, 6);
      }),
    );
  });
});

describe("Property 3: Pose fields preserved", () => {
  it("ops change only the allowed axis of bounds; size/scale/rotation unchanged", () => {
    const nodeArb = fc.tuple(poseArb, poseArb, poseArb).map(([a, b, c]) => [
      nodeFrom("a", { x: a.x, y: a.y, width: a.width, height: a.height }, a.rotation, a.scaleX, a.scaleY),
      nodeFrom("b", { x: b.x + 40, y: b.y + 10, width: b.width, height: b.height }, b.rotation, b.scaleX, b.scaleY),
      nodeFrom("c", { x: c.x + 120, y: c.y + 20, width: c.width, height: c.height }, c.rotation, c.scaleX, c.scaleY),
    ]);

    fc.assert(
      fc.property(nodeArb, fc.constantFrom(...ALL_OPS), (nodes, op) => {
        const moves = computeAlignDistributeMoves(op, nodes);
        const after = applyMoves(nodes, moves);
        const horizontal =
          op === "alignLeft" ||
          op === "alignCenterX" ||
          op === "alignRight" ||
          op === "distributeHorizontal";

        for (let i = 0; i < nodes.length; i += 1) {
          const before = nodes[i]!;
          const next = after[i]!;
          expect(next.bounds.width).toBe(before.bounds.width);
          expect(next.bounds.height).toBe(before.bounds.height);
          expect(next.scaleX).toBe(before.scaleX);
          expect(next.scaleY).toBe(before.scaleY);
          expect(next.rotation).toBe(before.rotation);
          if (horizontal) {
            expect(next.bounds.y + 0).toBe(before.bounds.y + 0);
          } else {
            expect(next.bounds.x + 0).toBe(before.bounds.x + 0);
          }
        }
      }),
    );
  });
});

describe("Property 4: Distribute equalizes adjacent gaps", () => {
  it("after distribute, adjacent gaps equal and outer extremes match pre-op", () => {
    const nodeArb = fc.tuple(poseArb, poseArb, poseArb).map(([a, b, c]) => [
      nodeFrom("a", { x: a.x, y: a.y, width: a.width, height: a.height }, a.rotation, a.scaleX, a.scaleY),
      nodeFrom("b", { x: b.x + 30, y: b.y + 15, width: b.width, height: b.height }, b.rotation, b.scaleX, b.scaleY),
      nodeFrom("c", { x: c.x + 150, y: c.y + 90, width: c.width, height: c.height }, c.rotation, c.scaleX, c.scaleY),
    ]);

    fc.assert(
      fc.property(
        nodeArb,
        fc.constantFrom("distributeHorizontal" as const, "distributeVertical" as const),
        (nodes, op) => {
          const axis = op === "distributeHorizontal" ? "x" : "y";
          const beforeSorted = sortByCenter(nodes, axis);
          const firstId = beforeSorted[0]!.id;
          const lastId = beforeSorted[beforeSorted.length - 1]!.id;
          const firstBefore = visualAabb(beforeSorted[0]!);
          const lastBefore = visualAabb(beforeSorted[beforeSorted.length - 1]!);

          const afterById = new Map(
            applyMoves(nodes, computeAlignDistributeMoves(op, nodes)).map((n) => [n.id, n]),
          );
          const afterInSortOrder = beforeSorted.map((n) => afterById.get(n.id)!);
          const afterAabbs = afterInSortOrder.map(visualAabb);
          const firstAfter = visualAabb(afterById.get(firstId)!);
          const lastAfter = visualAabb(afterById.get(lastId)!);

          if (axis === "x") {
            expect(firstAfter.x).toBeCloseTo(firstBefore.x, 5);
            expect(lastAfter.x + lastAfter.width).toBeCloseTo(lastBefore.x + lastBefore.width, 5);
          } else {
            expect(firstAfter.y).toBeCloseTo(firstBefore.y, 5);
            expect(lastAfter.y + lastAfter.height).toBeCloseTo(
              lastBefore.y + lastBefore.height,
              5,
            );
          }

          const gaps = adjacentGaps(afterAabbs, axis);
          for (let i = 1; i < gaps.length; i += 1) {
            expect(Math.abs(gaps[i]! - gaps[0]!)).toBeLessThan(TOLERANCE * 100);
          }
        },
      ),
    );
  });
});

describe("Property 2: Align matches union edges/centers", () => {
  it("after align, each target edge/center equals pre-op union", () => {
    const nodeArb = fc.tuple(poseArb, poseArb).map(([a, b]) => [
      nodeFrom("a", { x: a.x, y: a.y, width: a.width, height: a.height }, a.rotation, a.scaleX, a.scaleY),
      nodeFrom("b", { x: b.x + 60, y: b.y + 40, width: b.width, height: b.height }, b.rotation, b.scaleX, b.scaleY),
    ]);

    fc.assert(
      fc.property(nodeArb, fc.constantFrom(...ALIGN_OPS), (nodes, op) => {
        const beforeAabbs = nodes.map(visualAabb);
        const unionX = Math.min(...beforeAabbs.map((r) => r.x));
        const unionY = Math.min(...beforeAabbs.map((r) => r.y));
        const unionRight = Math.max(...beforeAabbs.map((r) => r.x + r.width));
        const unionBottom = Math.max(...beforeAabbs.map((r) => r.y + r.height));
        const unionCx = (unionX + unionRight) / 2;
        const unionCy = (unionY + unionBottom) / 2;

        const after = applyMoves(nodes, computeAlignDistributeMoves(op, nodes));
        for (const n of after) {
          const aabb = visualAabb(n);
          switch (op) {
            case "alignLeft":
              expect(aabb.x).toBeCloseTo(unionX, 5);
              break;
            case "alignCenterX":
              expect(centerX(aabb)).toBeCloseTo(unionCx, 5);
              break;
            case "alignRight":
              expect(aabb.x + aabb.width).toBeCloseTo(unionRight, 5);
              break;
            case "alignTop":
              expect(aabb.y).toBeCloseTo(unionY, 5);
              break;
            case "alignCenterY":
              expect(centerY(aabb)).toBeCloseTo(unionCy, 5);
              break;
            case "alignBottom":
              expect(aabb.y + aabb.height).toBeCloseTo(unionBottom, 5);
              break;
            default:
              break;
          }
        }
      }),
    );
  });
});
