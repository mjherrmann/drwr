import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { MAJOR_GRID_INTERVAL } from "../config";
import { createNodeRecord } from "../store/factories";
import { asNodeId } from "../types";
import {
  adaptivePerimeterPorts,
  encodeParametricPortId,
  parseParametricPortId,
  PORT_COINCIDENCE_EPSILON,
  type ParametricPortEdge,
} from "./index";

const positiveSize = fc.double({ min: 8, max: 400, noNaN: true, noDefaultInfinity: true });
const positiveUnit = fc.double({ min: 4, max: 64, noNaN: true, noDefaultInfinity: true });

const CARDINALS = ["north", "east", "south", "west"] as const;
const CORNERS = ["nw", "ne", "se", "sw"] as const;

function edgeLength(edge: ParametricPortEdge, w: number, h: number): number {
  return edge === "n" || edge === "s" ? w : h;
}

function parametricOnEdge(
  ports: ReturnType<typeof adaptivePerimeterPorts>,
  edge: ParametricPortEdge,
): typeof ports {
  return ports.filter((p) => {
    if (!p.id.startsWith(`p:${edge}:`)) return false;
    try {
      return parseParametricPortId(p.id).edge === edge;
    } catch {
      return false;
    }
  });
}

describe("Property 1: Offer anchors and zoom densification", () => {
  it("always includes cardinals; corners when an edge is long; finer unit densifies", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, (width, height) => {
        const node = createNodeRecord({
          id: asNodeId("spacing"),
          type: "rect",
          bounds: { x: 0, y: 0, width, height },
        });
        const coarse = adaptivePerimeterPorts(node, 64);
        const fine = adaptivePerimeterPorts(node, 8);
        for (const id of CARDINALS) {
          expect(fine.some((p) => p.id === id)).toBe(true);
          expect(coarse.some((p) => p.id === id)).toBe(true);
        }
        const coarseAllShort = width < 2 * 64 && height < 2 * 64;
        const fineAllShort = width < 2 * 8 && height < 2 * 8;
        if (!fineAllShort) {
          for (const id of CORNERS) {
            expect(fine.some((p) => p.id === id)).toBe(true);
          }
        }
        if (!coarseAllShort) {
          for (const id of CORNERS) {
            expect(coarse.some((p) => p.id === id)).toBe(true);
          }
        }
        expect(fine.length).toBeGreaterThanOrEqual(coarse.length);
      }),
      { numRuns: 80 },
    );
  });
});

describe("Property 2: Short edge", () => {
  it("edges with L ≤ MAJOR·unit have no parametric ids on that AABB letter", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, positiveUnit, (width, height, unit) => {
        const node = createNodeRecord({
          id: asNodeId("short-edge"),
          type: "rect",
          bounds: { x: 0, y: 0, width, height },
        });
        const ports = adaptivePerimeterPorts(node, unit);
        for (const edge of ["n", "e", "s", "w"] as const) {
          const L = edgeLength(edge, width, height);
          if (L <= MAJOR_GRID_INTERVAL * unit) {
            expect(parametricOnEdge(ports, edge)).toHaveLength(0);
          }
        }
      }),
      { numRuns: 80 },
    );
  });
});

describe("Property 6: Named coincidence", () => {
  it("no duplicate local positions; midpoint parametric ids are not emitted", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, positiveUnit, (width, height, unit) => {
        const node = createNodeRecord({
          id: asNodeId("coincidence"),
          type: "rect",
          bounds: { x: 0, y: 0, width, height },
        });
        const ports = adaptivePerimeterPorts(node, unit);
        const keys = ports.map((p) => `${p.local.x.toFixed(9)},${p.local.y.toFixed(9)}`);
        expect(new Set(keys).size).toBe(keys.length);

        for (const edge of ["n", "e", "s", "w"] as const) {
          const midId = encodeParametricPortId(edge, 0.5);
          expect(ports.some((p) => p.id === midId)).toBe(false);
        }

        void PORT_COINCIDENCE_EPSILON;
        expect(ports.some((p) => p.id === "north")).toBe(true);
      }),
      { numRuns: 80 },
    );
  });
});
