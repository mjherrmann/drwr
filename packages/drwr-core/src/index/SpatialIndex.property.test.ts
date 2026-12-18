/**
 * Property-based test: SpatialIndex.queryRange returns exactly the same IDs
 * as a brute-force AABB intersection filter for any random set of entries
 * and any random query rectangle.
 *
 * Validates: Requirements 4.1, 4.2
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import type { NodeId, Rect } from "../types";

import { SpatialIndex, type SpatialEntry } from "./SpatialIndex";

// ---------------------------------------------------------------------------
// Brute-force reference
// ---------------------------------------------------------------------------

function intersects(entry: SpatialEntry, rect: Rect): boolean {
  return (
    entry.maxX >= rect.x &&
    entry.minX <= rect.x + rect.width &&
    entry.maxY >= rect.y &&
    entry.minY <= rect.y + rect.height
  );
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const arbCoord = fc.double({ min: -1000, max: 1000, noNaN: true });
const arbSize = fc.double({ min: 1, max: 500, noNaN: true });

const arbSpatialEntry: fc.Arbitrary<SpatialEntry> = fc
  .tuple(fc.nat({ max: 999 }), arbCoord, arbCoord, arbSize, arbSize)
  .map(([id, x, y, w, h]) => ({
    id: `node-${id}` as NodeId,
    kind: "node" as const,
    minX: x,
    minY: y,
    maxX: x + w,
    maxY: y + h,
  }));

const arbRect: fc.Arbitrary<Rect> = fc
  .tuple(arbCoord, arbCoord, arbSize, arbSize)
  .map(([x, y, w, h]) => ({ x, y, width: w, height: h }));

// ---------------------------------------------------------------------------
// Property
// ---------------------------------------------------------------------------

describe("SpatialIndex property test", () => {
  it("queryRange results match brute-force filter for random node sets", () => {
    fc.assert(
      fc.property(
        fc.array(arbSpatialEntry, { minLength: 0, maxLength: 50 }),
        arbRect,
        (entries, queryRect) => {
          const index = new SpatialIndex();
          index.rebuild(entries);

          const indexIds = new Set(
            index.queryRange(queryRect).map((e) => e.id),
          );

          const bruteForceIds = new Set(
            entries.filter((e) => intersects(e, queryRect)).map((e) => e.id),
          );

          expect(indexIds).toEqual(bruteForceIds);
        },
      ),
      { numRuns: 1000 },
    );
  });
});
