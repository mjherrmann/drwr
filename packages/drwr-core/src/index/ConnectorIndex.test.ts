import { describe, expect, it } from "vitest";

import type { ConnectorId, ConnectorRecord, NodeId } from "../types";

import { ConnectorIndex } from "./ConnectorIndex";

function makeConnector(id: string): ConnectorRecord {
  return {
    id: id as ConnectorId,
    type: "straight",
    source: { kind: "port", nodeId: "src" as NodeId },
    target: { kind: "port", nodeId: "tgt" as NodeId },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: {} as ConnectorRecord["style"],
  };
}

describe("ConnectorIndex", () => {
  describe("rebuild", () => {
    it("builds from an array and reports correct size", () => {
      const idx = new ConnectorIndex();
      const conns = [makeConnector("c1"), makeConnector("c2"), makeConnector("c3")];
      idx.rebuild(conns);
      expect(idx.size).toBe(3);
    });

    it("makes all entries accessible via get", () => {
      const idx = new ConnectorIndex();
      const conns = [makeConnector("c1"), makeConnector("c2")];
      idx.rebuild(conns);
      expect(idx.get("c1" as ConnectorId)).toBe(conns[0]);
      expect(idx.get("c2" as ConnectorId)).toBe(conns[1]);
    });

    it("clears old entries — only new set is present after rebuild", () => {
      const idx = new ConnectorIndex();
      idx.rebuild([makeConnector("old1"), makeConnector("old2")]);
      const newConns = [makeConnector("new1")];
      idx.rebuild(newConns);
      expect(idx.size).toBe(1);
      expect(idx.has("old1" as ConnectorId)).toBe(false);
      expect(idx.has("old2" as ConnectorId)).toBe(false);
      expect(idx.get("new1" as ConnectorId)).toBe(newConns[0]);
    });
  });

  describe("add", () => {
    it("adds a single entry and increments size", () => {
      const idx = new ConnectorIndex();
      expect(idx.size).toBe(0);
      const conn = makeConnector("a1");
      idx.add(conn);
      expect(idx.size).toBe(1);
    });

    it("makes the added entry retrievable via get and has", () => {
      const idx = new ConnectorIndex();
      const conn = makeConnector("a1");
      idx.add(conn);
      expect(idx.get("a1" as ConnectorId)).toBe(conn);
      expect(idx.has("a1" as ConnectorId)).toBe(true);
    });
  });

  describe("remove", () => {
    it("removes an entry so get returns undefined and has returns false", () => {
      const idx = new ConnectorIndex();
      idx.add(makeConnector("r1"));
      idx.remove("r1" as ConnectorId);
      expect(idx.get("r1" as ConnectorId)).toBeUndefined();
      expect(idx.has("r1" as ConnectorId)).toBe(false);
    });

    it("decrements size after removal", () => {
      const idx = new ConnectorIndex();
      idx.add(makeConnector("r1"));
      idx.add(makeConnector("r2"));
      expect(idx.size).toBe(2);
      idx.remove("r1" as ConnectorId);
      expect(idx.size).toBe(1);
    });
  });

  describe("update", () => {
    it("replaces the record for an existing id", () => {
      const idx = new ConnectorIndex();
      const original = makeConnector("u1");
      idx.add(original);
      const updated: ConnectorRecord = { ...makeConnector("u1"), zIndex: 99 };
      idx.update("u1" as ConnectorId, updated);
      expect(idx.get("u1" as ConnectorId)).toBe(updated);
      expect(idx.get("u1" as ConnectorId)).not.toBe(original);
      expect(idx.size).toBe(1);
    });
  });

  describe("O(1) correctness", () => {
    it("get returns the exact record reference, not just a truthy value", () => {
      const idx = new ConnectorIndex();
      const c1 = makeConnector("x1");
      const c2 = makeConnector("x2");
      idx.rebuild([c1, c2]);
      expect(idx.get("x1" as ConnectorId)).toBe(c1);
      expect(idx.get("x2" as ConnectorId)).toBe(c2);
      expect(idx.get("missing" as ConnectorId)).toBeUndefined();
    });
  });
});
