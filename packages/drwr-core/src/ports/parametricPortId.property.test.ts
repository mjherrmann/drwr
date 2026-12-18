import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  encodeParametricPortId,
  parseParametricPortId,
  type ParametricPortEdge,
} from "./parametricPortId";

const edges = fc.constantFrom<ParametricPortEdge>("n", "e", "s", "w");
const tArb = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });

describe("Property 4: Round-trip parametric id", () => {
  it("parse(encode(edge, t)) recovers edge and t within 5e-7; re-encode is stable", () => {
    fc.assert(
      fc.property(edges, tArb, (edge, t) => {
        const encoded = encodeParametricPortId(edge, t);
        const parsed = parseParametricPortId(encoded);
        expect(parsed.edge).toBe(edge);
        expect(Math.abs(parsed.t - t)).toBeLessThanOrEqual(5e-7);
        expect(encodeParametricPortId(parsed.edge, parsed.t)).toBe(encoded);
      }),
      { numRuns: 200 },
    );
  });
});
