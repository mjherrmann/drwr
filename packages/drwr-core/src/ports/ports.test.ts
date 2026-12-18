/**
 * AABB port utility unit tests (core). Outline-attachment cases live in plugin-shapes-basic.
 */

import { describe, expect, it } from "vitest";

import { mapLocalToWorld } from "../geometry";
import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord } from "../types";
import {
  defaultEdgePorts,
  perimeterPorts,
  portMarkerWorld,
  portWorldTangent,
  resolvePortWorld,
} from "./index";

function makeNode(width: number, height: number): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`node-${width}x${height}`),
    type: "rect",
    bounds: { x: 0, y: 0, width, height },
  });
}

describe("perimeterPorts", () => {
  it("returns 16 ports in perimeter order", () => {
    const node = makeNode(80, 60);
    const ports = perimeterPorts(node);
    expect(ports.map((p) => p.id)).toEqual([
      "nw",
      "n-q1",
      "north",
      "n-q2",
      "ne",
      "e-q1",
      "east",
      "e-q2",
      "se",
      "s-q2",
      "south",
      "s-q1",
      "sw",
      "w-q1",
      "west",
      "w-q2",
    ]);
  });

  it("places cardinal ports at edge midpoints", () => {
    const node = makeNode(100, 40);
    const byId = Object.fromEntries(perimeterPorts(node).map((p) => [p.id, p.local]));
    expect(byId.north).toEqual({ x: 50, y: 0 });
    expect(byId.east).toEqual({ x: 100, y: 20 });
    expect(byId.south).toEqual({ x: 50, y: 40 });
    expect(byId.west).toEqual({ x: 0, y: 20 });
  });
});

describe("resolvePortWorld", () => {
  it("uses AABB marker when no projector is provided", () => {
    const node = makeNode(80, 60);
    const resolved = resolvePortWorld(node, "east", perimeterPorts);
    expect(resolved.position).toEqual(mapLocalToWorld({ x: 80, y: 30 }, node));
  });

  it("applies optional projectAttachment", () => {
    const node = makeNode(80, 60);
    const resolved = resolvePortWorld(node, "east", perimeterPorts, {
      projectAttachment: () => ({ x: 70, y: 30 }),
    });
    expect(resolved.position).toEqual(mapLocalToWorld({ x: 70, y: 30 }, node));
  });

  it("throws for unknown port id", () => {
    const node = makeNode(80, 60);
    expect(() => resolvePortWorld(node, "missing", perimeterPorts)).toThrow(/missing/);
  });
});

describe("defaultEdgePorts", () => {
  it("returns four cardinal ports matching perimeterPorts", () => {
    const node = makeNode(80, 60);
    const edge = defaultEdgePorts(node);
    const peri = perimeterPorts(node);
    for (const p of edge) {
      expect(peri.find((q) => q.id === p.id)?.local).toEqual(p.local);
    }
  });
});

describe("portMarkerWorld / portWorldTangent", () => {
  it("maps marker to world and returns unit east tangent for east port", () => {
    const node = makeNode(80, 60);
    const port = perimeterPorts(node).find((p) => p.id === "east")!;
    expect(portMarkerWorld(node, port)).toEqual(mapLocalToWorld(port.local, node));
    const tangent = portWorldTangent(node, port);
    expect(Math.hypot(tangent.x, tangent.y)).toBeCloseTo(1);
    expect(tangent.x).toBeGreaterThan(0.9);
  });
});
