import { describe, expect, it } from "vitest";

import type { NodeId, NodeRecord } from "../types";

import { NodeIndex } from "./NodeIndex";

function makeNode(id: string): NodeRecord {
  return {
    id: id as NodeId,
    type: "test",
    bounds: { x: 0, y: 0, width: 100, height: 50 },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 0,
    style: {} as NodeRecord["style"],
    label: {} as NodeRecord["label"],
  };
}

describe("NodeIndex", () => {
  describe("rebuild", () => {
    it("builds from an array and reports correct size", () => {
      const idx = new NodeIndex();
      const nodes = [makeNode("n1"), makeNode("n2"), makeNode("n3")];
      idx.rebuild(nodes);
      expect(idx.size).toBe(3);
    });

    it("makes all entries accessible via get", () => {
      const idx = new NodeIndex();
      const nodes = [makeNode("n1"), makeNode("n2")];
      idx.rebuild(nodes);
      expect(idx.get("n1" as NodeId)).toBe(nodes[0]);
      expect(idx.get("n2" as NodeId)).toBe(nodes[1]);
    });

    it("clears old entries — only new set is present after rebuild", () => {
      const idx = new NodeIndex();
      idx.rebuild([makeNode("old1"), makeNode("old2")]);
      const newNodes = [makeNode("new1")];
      idx.rebuild(newNodes);
      expect(idx.size).toBe(1);
      expect(idx.has("old1" as NodeId)).toBe(false);
      expect(idx.has("old2" as NodeId)).toBe(false);
      expect(idx.get("new1" as NodeId)).toBe(newNodes[0]);
    });
  });

  describe("add", () => {
    it("adds a single entry and increments size", () => {
      const idx = new NodeIndex();
      expect(idx.size).toBe(0);
      const node = makeNode("a1");
      idx.add(node);
      expect(idx.size).toBe(1);
    });

    it("makes the added entry retrievable via get and has", () => {
      const idx = new NodeIndex();
      const node = makeNode("a1");
      idx.add(node);
      expect(idx.get("a1" as NodeId)).toBe(node);
      expect(idx.has("a1" as NodeId)).toBe(true);
    });
  });

  describe("remove", () => {
    it("removes an entry so get returns undefined and has returns false", () => {
      const idx = new NodeIndex();
      idx.add(makeNode("r1"));
      idx.remove("r1" as NodeId);
      expect(idx.get("r1" as NodeId)).toBeUndefined();
      expect(idx.has("r1" as NodeId)).toBe(false);
    });

    it("decrements size after removal", () => {
      const idx = new NodeIndex();
      idx.add(makeNode("r1"));
      idx.add(makeNode("r2"));
      expect(idx.size).toBe(2);
      idx.remove("r1" as NodeId);
      expect(idx.size).toBe(1);
    });
  });

  describe("update", () => {
    it("replaces the record for an existing id", () => {
      const idx = new NodeIndex();
      const original = makeNode("u1");
      idx.add(original);
      const updated = { ...makeNode("u1"), rotation: 90 };
      idx.update("u1" as NodeId, updated);
      expect(idx.get("u1" as NodeId)).toBe(updated);
      expect(idx.get("u1" as NodeId)).not.toBe(original);
      expect(idx.size).toBe(1);
    });
  });

  describe("O(1) correctness", () => {
    it("get returns the exact record reference, not just a truthy value", () => {
      const idx = new NodeIndex();
      const n1 = makeNode("x1");
      const n2 = makeNode("x2");
      idx.rebuild([n1, n2]);
      expect(idx.get("x1" as NodeId)).toBe(n1);
      expect(idx.get("x2" as NodeId)).toBe(n2);
      expect(idx.get("missing" as NodeId)).toBeUndefined();
    });
  });
});
