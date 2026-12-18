import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store/factories";
import { asNodeId } from "../types";
import { perimeterPorts } from "./index";
import { resolvePortDefinition } from "./resolvePortDefinition";

const LEGACY_IDS = [
  "nw",
  "ne",
  "se",
  "sw",
  "north",
  "east",
  "south",
  "west",
  "n-q1",
  "n-q2",
  "e-q1",
  "e-q2",
  "s-q1",
  "s-q2",
  "w-q1",
  "w-q2",
] as const;

const positiveSize = fc.double({ min: 1, max: 500, noNaN: true, noDefaultInfinity: true });

describe("Property 5: Legacy marker parity", () => {
  it("resolving cardinals, corners, and quarters matches perimeterPorts locals", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, (width, height) => {
        const node = createNodeRecord({
          id: asNodeId("legacy-parity"),
          type: "rect",
          bounds: { x: 0, y: 0, width, height },
        });
        const byId = Object.fromEntries(perimeterPorts(node).map((p) => [p.id, p.local]));
        for (const id of LEGACY_IDS) {
          const resolved = resolvePortDefinition(node, id);
          expect(resolved.local.x).toBeCloseTo(byId[id]!.x, 10);
          expect(resolved.local.y).toBeCloseTo(byId[id]!.y, 10);
        }
      }),
      { numRuns: 100 },
    );
  });
});
