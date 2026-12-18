import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord, type Rect } from "../types";
import {
  computeAlignDistributeMoves,
  selectionUnionAabb,
  visualAabb,
  type AlignDistributeMove,
  type AlignDistributeOp,
} from "./alignDistribute";

const TYPE = "basic.square";

function node(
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

function assertOnlyXyMutated(moves: readonly AlignDistributeMove[]): void {
  for (const move of moves) {
    expect(move.nextBounds.width).toBe(move.previousBounds.width);
    expect(move.nextBounds.height).toBe(move.previousBounds.height);
  }
}

function centerX(r: Rect): number {
  return r.x + r.width / 2;
}

function centerY(r: Rect): number {
  return r.y + r.height / 2;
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

describe("selectionUnionAabb", () => {
  it("returns null for empty input", () => {
    expect(selectionUnionAabb([])).toBeNull();
  });

  it("unions visual AABBs without padding", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 20, height: 20 }),
      node("b", { x: 50, y: 30, width: 30, height: 40 }),
    ];
    expect(selectionUnionAabb(nodes)).toEqual({ x: 0, y: 0, width: 80, height: 70 });
  });
});

describe("align ops", () => {
  const pair = [
    node("a", { x: 0, y: 10, width: 20, height: 20 }),
    node("b", { x: 50, y: 40, width: 30, height: 40 }),
  ];

  it("alignLeft matches union left edge", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignLeft", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      expect(visualAabb(n).x).toBeCloseTo(union.x, 9);
    }
  });

  it("alignCenterX matches union center X", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignCenterX", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      expect(centerX(visualAabb(n))).toBeCloseTo(centerX(union), 9);
    }
  });

  it("alignRight matches union right edge", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignRight", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      const aabb = visualAabb(n);
      expect(aabb.x + aabb.width).toBeCloseTo(union.x + union.width, 9);
    }
  });

  it("alignTop matches union top edge", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignTop", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      expect(visualAabb(n).y).toBeCloseTo(union.y, 9);
    }
  });

  it("alignCenterY matches union center Y", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignCenterY", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      expect(centerY(visualAabb(n))).toBeCloseTo(centerY(union), 9);
    }
  });

  it("alignBottom matches union bottom edge", () => {
    const union = selectionUnionAabb(pair)!;
    const moves = computeAlignDistributeMoves("alignBottom", pair);
    assertOnlyXyMutated(moves);
    const after = applyMoves(pair, moves);
    for (const n of after) {
      const aabb = visualAabb(n);
      expect(aabb.y + aabb.height).toBeCloseTo(union.y + union.height, 9);
    }
  });

  it("returns [] when already aligned", () => {
    const aligned = [
      node("a", { x: 0, y: 0, width: 20, height: 20 }),
      node("b", { x: 0, y: 40, width: 30, height: 20 }),
    ];
    expect(computeAlignDistributeMoves("alignLeft", aligned)).toEqual([]);
  });

  it("returns [] when fewer than two nodes", () => {
    expect(computeAlignDistributeMoves("alignLeft", [])).toEqual([]);
    expect(
      computeAlignDistributeMoves("alignLeft", [node("a", { x: 0, y: 0, width: 10, height: 10 })]),
    ).toEqual([]);
  });

  it("mutates only bounds.x and/or bounds.y in entries", () => {
    const ops: AlignDistributeOp[] = [
      "alignLeft",
      "alignCenterX",
      "alignRight",
      "alignTop",
      "alignCenterY",
      "alignBottom",
    ];
    for (const op of ops) {
      assertOnlyXyMutated(computeAlignDistributeMoves(op, pair));
    }
  });
});

describe("distribute ops", () => {
  it("distributeHorizontal equalizes adjacent gaps and pins extremes", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 10, height: 10 }),
      node("b", { x: 20, y: 5, width: 10, height: 10 }),
      node("c", { x: 80, y: 0, width: 10, height: 10 }),
    ];
    const before = nodes.map(visualAabb);
    const moves = computeAlignDistributeMoves("distributeHorizontal", nodes);
    const after = applyMoves(nodes, moves);
    const afterAabbs = after.map(visualAabb);

    expect(afterAabbs[0]!.x).toBeCloseTo(before[0]!.x, 9);
    expect(afterAabbs[2]!.x + afterAabbs[2]!.width).toBeCloseTo(
      before[2]!.x + before[2]!.width,
      9,
    );
    const gaps = adjacentGaps(afterAabbs, "x");
    expect(gaps[0]).toBeCloseTo(gaps[1]!, 9);
    // Axis isolation: y unchanged
    for (let i = 0; i < nodes.length; i += 1) {
      expect(after[i]!.bounds.y).toBe(nodes[i]!.bounds.y);
    }
  });

  it("distributeVertical equalizes adjacent gaps and pins extremes", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 10, height: 10 }),
      node("b", { x: 5, y: 20, width: 10, height: 10 }),
      node("c", { x: 0, y: 80, width: 10, height: 10 }),
    ];
    const before = nodes.map(visualAabb);
    const moves = computeAlignDistributeMoves("distributeVertical", nodes);
    const after = applyMoves(nodes, moves);
    const afterAabbs = after.map(visualAabb);

    expect(afterAabbs[0]!.y).toBeCloseTo(before[0]!.y, 9);
    expect(afterAabbs[2]!.y + afterAabbs[2]!.height).toBeCloseTo(
      before[2]!.y + before[2]!.height,
      9,
    );
    const gaps = adjacentGaps(afterAabbs, "y");
    expect(gaps[0]).toBeCloseTo(gaps[1]!, 9);
    for (let i = 0; i < nodes.length; i += 1) {
      expect(after[i]!.bounds.x).toBe(nodes[i]!.bounds.x);
    }
  });

  it("returns [] when fewer than three nodes", () => {
    const two = [
      node("a", { x: 0, y: 0, width: 10, height: 10 }),
      node("b", { x: 40, y: 0, width: 10, height: 10 }),
    ];
    expect(computeAlignDistributeMoves("distributeHorizontal", two)).toEqual([]);
    expect(computeAlignDistributeMoves("distributeVertical", two)).toEqual([]);
  });

  it("returns [] when already distributed", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 10, height: 10 }),
      node("b", { x: 40, y: 0, width: 10, height: 10 }),
      node("c", { x: 80, y: 0, width: 10, height: 10 }),
    ];
    expect(computeAlignDistributeMoves("distributeHorizontal", nodes)).toEqual([]);
  });

  it("equalizes overlapping boxes with negative gaps", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 30, height: 10 }),
      node("b", { x: 10, y: 0, width: 30, height: 10 }),
      node("c", { x: 100, y: 0, width: 20, height: 10 }),
    ];
    const moves = computeAlignDistributeMoves("distributeHorizontal", nodes);
    const afterAabbs = applyMoves(nodes, moves).map(visualAabb);
    const gaps = adjacentGaps(afterAabbs, "x");
    expect(gaps[0]).toBeCloseTo(gaps[1]!, 9);
  });
});

describe("rotated / scaled nodes", () => {
  it("alignLeft matches union left for a rotated node", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 40, height: 20 }),
      node("b", { x: 80, y: 10, width: 40, height: 20 }, 45),
    ];
    const union = selectionUnionAabb(nodes)!;
    const moves = computeAlignDistributeMoves("alignLeft", nodes);
    const after = applyMoves(nodes, moves);
    for (const n of after) {
      expect(visualAabb(n).x).toBeCloseTo(union.x, 6);
    }
    const rotated = after.find((n) => n.id === asNodeId("b"))!;
    expect(rotated.rotation).toBe(45);
    expect(rotated.scaleX).toBe(1);
    expect(rotated.scaleY).toBe(1);
    expect(rotated.bounds.width).toBe(40);
    expect(rotated.bounds.height).toBe(20);
  });

  it("alignTop matches union top for a scaled node", () => {
    const nodes = [
      node("a", { x: 0, y: 50, width: 30, height: 20 }, 0, 1.5, 1),
      node("b", { x: 60, y: 10, width: 30, height: 20 }),
    ];
    const union = selectionUnionAabb(nodes)!;
    const moves = computeAlignDistributeMoves("alignTop", nodes);
    const after = applyMoves(nodes, moves);
    for (const n of after) {
      expect(visualAabb(n).y).toBeCloseTo(union.y, 6);
    }
    const scaled = after.find((n) => n.id === asNodeId("a"))!;
    expect(scaled.rotation).toBe(0);
    expect(scaled.scaleX).toBe(1.5);
    expect(scaled.scaleY).toBe(1);
    expect(scaled.bounds.width).toBe(30);
    expect(scaled.bounds.height).toBe(20);
  });

  it("distributeHorizontal with a rotated intermediate preserves pose fields", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 20, height: 20 }),
      node("b", { x: 30, y: 0, width: 20, height: 20 }, 30),
      node("c", { x: 120, y: 0, width: 20, height: 20 }),
    ];
    const moves = computeAlignDistributeMoves("distributeHorizontal", nodes);
    const after = applyMoves(nodes, moves);
    const mid = after.find((n) => n.id === asNodeId("b"))!;
    expect(mid.rotation).toBe(30);
    expect(mid.scaleX).toBe(1);
    expect(mid.scaleY).toBe(1);
    expect(mid.bounds.width).toBe(20);
    expect(mid.bounds.height).toBe(20);
    const gaps = adjacentGaps(after.map(visualAabb), "x");
    expect(gaps[0]).toBeCloseTo(gaps[1]!, 6);
  });
});
