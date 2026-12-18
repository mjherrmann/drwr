import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord } from "../types";
import { encodeOutlineEdgePortId, encodeParametricPortId } from "./parametricPortId";
import { perimeterPorts } from "./index";
import { resolvePortDefinition } from "./resolvePortDefinition";

function makeNode(width: number, height: number): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`node-${width}x${height}`),
    type: "rect",
    bounds: { x: 0, y: 0, width, height },
  });
}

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

describe("resolvePortDefinition", () => {
  it("matches perimeterPorts locals for cardinals, corners, and quarters", () => {
    const node = makeNode(80, 60);
    const byId = Object.fromEntries(perimeterPorts(node).map((p) => [p.id, p.local]));
    for (const id of LEGACY_IDS) {
      expect(resolvePortDefinition(node, id).local).toEqual(byId[id]);
      expect(resolvePortDefinition(node, id).id).toBe(id);
    }
  });

  it("resolves parametric ids to expected locals", () => {
    const node = makeNode(100, 40);
    expect(resolvePortDefinition(node, "p:n:0.25").local).toEqual({ x: 25, y: 0 });
    expect(resolvePortDefinition(node, "p:e:0.5").local).toEqual({ x: 100, y: 20 });
    expect(resolvePortDefinition(node, "p:s:0.125").local).toEqual({ x: 12.5, y: 40 });
    expect(resolvePortDefinition(node, "p:w:0").local).toEqual({ x: 0, y: 0 });
    const encoded = encodeParametricPortId("e", 16 / 48);
    const local = resolvePortDefinition(node, encoded).local;
    expect(local.x).toBe(100);
    // Encode truncates to 6 fractional digits; resolve uses the parsed t.
    expect(local.y).toBeCloseTo(0.333333 * 40, 5);
  });

  it("throws for malformed and unknown ids with the id in the message", () => {
    const node = makeNode(80, 60);
    for (const id of ["missing", "p:x:1", "p:n:1.5", "n-q3"]) {
      expect(() => resolvePortDefinition(node, id)).toThrow(
        new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      );
    }
  });
});

describe("resolvePortDefinition outline edges", () => {
  it("maps p:o ids to circumcircle markers", () => {
    const node = createNodeRecord({
      id: asNodeId("t"),
      type: "triangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    const ring = [
      { x: 50, y: 0 },
      { x: 100, y: 80 },
      { x: 0, y: 80 },
    ];
    const id = encodeOutlineEdgePortId(2, 0.5);
    const port = resolvePortDefinition(node, id, { outlineRing: ring });
    const cx = 50;
    const cy = 40;
    const R = Math.hypot(50, 40);
    expect(Math.hypot(port.local.x - cx, port.local.y - cy)).toBeCloseTo(R, 6);
  });

  it("throws without outline ring", () => {
    const node = createNodeRecord({
      id: asNodeId("t"),
      type: "triangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    expect(() => resolvePortDefinition(node, "p:o0:0.5")).toThrow(/outline ring/);
  });
});
