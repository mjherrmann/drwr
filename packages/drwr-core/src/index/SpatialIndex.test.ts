import { describe, expect, it } from "vitest";

import type { NodeId } from "../types";

import { SpatialIndex, type SpatialEntry } from "./SpatialIndex";

function makeEntry(
  id: string,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): SpatialEntry {
  return { id: id as NodeId, kind: "node", minX, minY, maxX, maxY };
}

describe("SpatialIndex", () => {
  describe("upsert (insert)", () => {
    it("inserting a new entry increases size", () => {
      const idx = new SpatialIndex();
      expect(idx.size).toBe(0);
      idx.upsert(makeEntry("n1", 0, 0, 100, 50));
      expect(idx.size).toBe(1);
      idx.upsert(makeEntry("n2", 200, 200, 300, 300));
      expect(idx.size).toBe(2);
    });

    it("upserting same id replaces the entry (size unchanged)", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("n1", 0, 0, 100, 50));
      expect(idx.size).toBe(1);
      idx.upsert(makeEntry("n1", 50, 50, 150, 150));
      expect(idx.size).toBe(1);
    });
  });

  describe("remove", () => {
    it("removing an existing entry decreases size", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("n1", 0, 0, 100, 50));
      idx.upsert(makeEntry("n2", 200, 200, 300, 300));
      expect(idx.size).toBe(2);
      idx.remove("n1" as NodeId);
      expect(idx.size).toBe(1);
    });

    it("removing a non-existent id does nothing (no throw)", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("n1", 0, 0, 100, 50));
      expect(() => idx.remove("missing" as NodeId)).not.toThrow();
      expect(idx.size).toBe(1);
    });
  });

  describe("queryRange", () => {
    it("returns entries whose AABBs intersect the query rect", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("n1", 0, 0, 100, 100));
      idx.upsert(makeEntry("n2", 50, 50, 150, 150));

      const results = idx.queryRange({ x: 80, y: 80, width: 40, height: 40 });
      const ids = results.map((e) => e.id);
      expect(ids).toContain("n1");
      expect(ids).toContain("n2");
    });

    it("does not return entries fully outside the query rect", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("inside", 10, 10, 50, 50));
      idx.upsert(makeEntry("outside", 500, 500, 600, 600));

      const results = idx.queryRange({ x: 0, y: 0, width: 100, height: 100 });
      const ids = results.map((e) => e.id);
      expect(ids).toContain("inside");
      expect(ids).not.toContain("outside");
    });

    it("returns entries partially overlapping", () => {
      const idx = new SpatialIndex();
      // Entry straddles the right edge of the query rect
      idx.upsert(makeEntry("partial", 90, 10, 150, 50));

      const results = idx.queryRange({ x: 0, y: 0, width: 100, height: 100 });
      const ids = results.map((e) => e.id);
      expect(ids).toContain("partial");
    });

    it("returns empty result when no entries intersect", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("far", 1000, 1000, 1100, 1100));

      const results = idx.queryRange({ x: 0, y: 0, width: 50, height: 50 });
      expect(results).toHaveLength(0);
    });
  });

  describe("queryNearest", () => {
    it("returns entries within radius of point", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("close", 10, 10, 20, 20));
      idx.upsert(makeEntry("far", 500, 500, 510, 510));

      const results = idx.queryNearest({ x: 0, y: 0 }, 50);
      const ids = results.map((e) => e.id);
      expect(ids).toContain("close");
    });

    it("does not return entries outside radius", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("far", 500, 500, 510, 510));

      const results = idx.queryNearest({ x: 0, y: 0 }, 50);
      expect(results).toHaveLength(0);
    });

    it("handles point inside an entry AABB (distance = 0)", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("container", 0, 0, 200, 200));

      // Point is inside the AABB — distance is 0, always within any positive radius
      const results = idx.queryNearest({ x: 100, y: 100 }, 1);
      const ids = results.map((e) => e.id);
      expect(ids).toContain("container");
    });
  });

  describe("rebuild (bulk load)", () => {
    it("after rebuild, only new entries are present", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("old1", 0, 0, 10, 10));
      idx.upsert(makeEntry("old2", 20, 20, 30, 30));

      const newEntries = [
        makeEntry("new1", 100, 100, 200, 200),
        makeEntry("new2", 300, 300, 400, 400),
      ];
      idx.rebuild(newEntries);

      // Old entries gone
      const allResults = idx.queryRange({ x: -1000, y: -1000, width: 3000, height: 3000 });
      const ids = allResults.map((e) => e.id);
      expect(ids).not.toContain("old1");
      expect(ids).not.toContain("old2");
      expect(ids).toContain("new1");
      expect(ids).toContain("new2");
    });

    it("size matches number of new entries", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("old", 0, 0, 10, 10));

      const newEntries = [
        makeEntry("a", 0, 0, 10, 10),
        makeEntry("b", 20, 20, 30, 30),
        makeEntry("c", 40, 40, 50, 50),
      ];
      idx.rebuild(newEntries);
      expect(idx.size).toBe(3);
    });

    it("old entries are gone after rebuild", () => {
      const idx = new SpatialIndex();
      idx.upsert(makeEntry("survivor", 5, 5, 15, 15));
      idx.rebuild([makeEntry("replacement", 50, 50, 60, 60)]);

      // Querying the old location should not find the old entry
      const results = idx.queryRange({ x: 0, y: 0, width: 20, height: 20 });
      const ids = results.map((e) => e.id);
      expect(ids).not.toContain("survivor");
    });
  });
});
