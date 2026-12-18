import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type NodeId,
  type NodeRecord,
  type Rect,
} from "../types";
import { computeFlipMoves, type FlipNodeEntry } from "./flip";

const TYPE = "basic.square";

function node(id: string, bounds: Rect, rotation = 0): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: TYPE,
    bounds,
    rotation,
  });
}

function freeConnector(
  id: string,
  sourcePos: { x: number; y: number },
  targetPos: { x: number; y: number },
  waypoints: readonly { x: number; y: number }[] = [],
): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "line",
    source: { kind: "free", position: sourcePos },
    target: { kind: "free", position: targetPos },
    routing: "straight",
    waypoints,
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray: "", opacity: 1 },
  };
}

function selectedIds(...ids: string[]): ReadonlySet<NodeId> {
  return new Set(ids.map(asNodeId));
}

function findEntry(entries: readonly FlipNodeEntry[], id: string): FlipNodeEntry {
  const entry = entries.find((e) => e.nodeId === asNodeId(id));
  if (!entry) throw new Error(`No entry for node '${id}'`);
  return entry;
}

describe("computeFlipMoves", () => {
  describe("two nodes — horizontal flip", () => {
    it("mirrors positions and adjusts rotations", () => {
      // Use unrotated nodes so visual AABB = bounds
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 }, 30);
      const b = node("b", { x: 80, y: 0, width: 20, height: 20 }, 45);
      const ids = selectedIds("a", "b");

      const { nodeEntries } = computeFlipMoves("horizontal", [a, b], [], ids);

      expect(nodeEntries).toHaveLength(2);

      const entryA = findEntry(nodeEntries, "a");
      const entryB = findEntry(nodeEntries, "b");

      // Rotation: (360 - θ) % 360
      expect(entryA.nextRotation).toBe(330); // 360 - 30
      expect(entryB.nextRotation).toBe(315); // 360 - 45

      // Width/height unchanged
      expect(entryA.nextBounds.width).toBe(20);
      expect(entryA.nextBounds.height).toBe(20);
    });

    it("swaps positions for unrotated nodes", () => {
      // Unrotated: visual AABB = bounds, so centers are 10, 90
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 });
      const b = node("b", { x: 80, y: 0, width: 20, height: 20 });
      const ids = selectedIds("a", "b");

      const { nodeEntries } = computeFlipMoves("horizontal", [a, b], [], ids);

      const entryA = findEntry(nodeEntries, "a");
      const entryB = findEntry(nodeEntries, "b");

      // AABB: x=0..100, center x=50
      // Node A visual center x = 10, mirrored = 90 → dx = 80
      expect(entryA.nextBounds.x).toBe(80);
      expect(entryA.nextBounds.y).toBe(0);
      // Node B visual center x = 90, mirrored = 10 → dx = -80
      expect(entryB.nextBounds.x).toBe(0);
      expect(entryB.nextBounds.y).toBe(0);
    });
  });

  describe("two nodes — vertical flip", () => {
    it("mirrors positions and adjusts rotations", () => {
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 }, 30);
      const b = node("b", { x: 0, y: 80, width: 20, height: 20 }, 90);
      const ids = selectedIds("a", "b");

      const { nodeEntries } = computeFlipMoves("vertical", [a, b], [], ids);

      expect(nodeEntries).toHaveLength(2);

      const entryA = findEntry(nodeEntries, "a");
      const entryB = findEntry(nodeEntries, "b");

      // Rotation: (360 - θ) % 360 — same as horizontal to keep text readable
      expect(entryA.nextRotation).toBe(330); // 360 - 30
      expect(entryB.nextRotation).toBe(270); // 360 - 90
    });

    it("swaps positions for unrotated nodes", () => {
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 });
      const b = node("b", { x: 0, y: 80, width: 20, height: 20 });
      const ids = selectedIds("a", "b");

      const { nodeEntries } = computeFlipMoves("vertical", [a, b], [], ids);

      const entryA = findEntry(nodeEntries, "a");
      const entryB = findEntry(nodeEntries, "b");

      // AABB: y=0..100, center y=50
      // Node A visual center y = 10, mirrored = 90 → dy = 80
      expect(entryA.nextBounds.x).toBe(0);
      expect(entryA.nextBounds.y).toBe(80);
      // Node B visual center y = 90, mirrored = 10 → dy = -80
      expect(entryB.nextBounds.x).toBe(0);
      expect(entryB.nextBounds.y).toBe(0);
    });
  });

  describe("single node", () => {
    it("position unchanged, rotation flipped", () => {
      const a = node("a", { x: 50, y: 50, width: 40, height: 40 }, 60);
      const ids = selectedIds("a");

      const { nodeEntries } = computeFlipMoves("horizontal", [a], [], ids);

      expect(nodeEntries).toHaveLength(1);
      const entry = nodeEntries[0]!;

      // Single node: AABB center = node visual center → position delta = 0
      expect(entry.nextBounds.x).toBe(50);
      expect(entry.nextBounds.y).toBe(50);
      expect(entry.nextBounds.width).toBe(40);
      expect(entry.nextBounds.height).toBe(40);

      // Rotation flipped: (360 - 60) % 360 = 300
      expect(entry.nextRotation).toBe(300);
    });
  });

  describe("free connector endpoints mirrored", () => {
    it("mirrors free endpoints about AABB center", () => {
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 });
      const b = node("b", { x: 80, y: 0, width: 20, height: 20 });
      const conn = freeConnector("c1", { x: 10, y: 30 }, { x: 90, y: 30 });
      const ids = selectedIds("a", "b");

      const { connectorEntries } = computeFlipMoves("horizontal", [a, b], [conn], ids);

      expect(connectorEntries).toHaveLength(1);
      const entry = connectorEntries[0]!;

      // AABB center x = 50
      // Source x=10 → mirrored = 2*50-10 = 90, y unchanged
      expect(entry.nextSource).toEqual({ kind: "free", position: { x: 90, y: 30 } });
      // Target x=90 → mirrored = 2*50-90 = 10, y unchanged
      expect(entry.nextTarget).toEqual({ kind: "free", position: { x: 10, y: 30 } });
    });

    it("mirrors waypoints about AABB center", () => {
      const a = node("a", { x: 0, y: 0, width: 20, height: 20 });
      const b = node("b", { x: 80, y: 0, width: 20, height: 20 });
      const conn = freeConnector("c1", { x: 10, y: 30 }, { x: 90, y: 30 }, [
        { x: 30, y: 50 },
        { x: 70, y: 50 },
      ]);
      const ids = selectedIds("a", "b");

      const { connectorEntries } = computeFlipMoves("horizontal", [a, b], [conn], ids);

      const entry = connectorEntries[0]!;
      // Center x = 50; waypoint x=30 → 70, x=70 → 30
      expect(entry.nextWaypoints).toEqual([
        { x: 70, y: 50 },
        { x: 30, y: 50 },
      ]);
    });
  });
});
