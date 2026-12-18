import { describe, expect, it } from "vitest";

import { mapLocalToWorld } from "../geometry";
import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord, type Point } from "../types";
import {
  adaptivePerimeterPorts,
  encodeParametricPortId,
  perimeterPorts,
  portWorldTangent,
  resolvePortDefinition,
  resolvePortWorld,
} from "./index";

function makeNode(width: number, height: number, type = "rect"): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`node-${width}x${height}`),
    type,
    bounds: { x: 10, y: 20, width, height },
  });
}

/** Simple ellipse projector: attachment ≠ AABB marker on non-axis midpoints. */
function projectOntoEllipse(node: NodeRecord, markerLocal: Point): Point {
  const cx = node.bounds.width / 2;
  const cy = node.bounds.height / 2;
  const rx = cx;
  const ry = cy;
  const dx = markerLocal.x - cx;
  const dy = markerLocal.y - cy;
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return markerLocal;
  const scale = 1 / Math.hypot(dx / rx, dy / ry);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

describe("resolvePortWorld — without offer set", () => {
  it("resolves parametric ids absent from a coarser offer set", () => {
    const node = makeNode(160, 48);
    const fineId = encodeParametricPortId("n", 16 / 160);
    const coarseOffer = adaptivePerimeterPorts(node, 64);
    expect(coarseOffer.some((p) => p.id === fineId)).toBe(false);

    const resolved = resolvePortWorld(node, fineId);
    expect(resolved.position).toEqual(
      mapLocalToWorld(resolvePortDefinition(node, fineId).local, node),
    );
  });

  it("applies outline projection so attachment ≠ AABB marker", () => {
    const node = makeNode(80, 60, "circle");
    const portId = encodeParametricPortId("n", 0.25);
    const marker = resolvePortDefinition(node, portId).local;
    const attachment = projectOntoEllipse(node, marker);
    expect(attachment).not.toEqual(marker);

    const resolved = resolvePortWorld(node, portId, undefined, {
      projectAttachment: projectOntoEllipse,
    });
    expect(resolved.position).toEqual(mapLocalToWorld(attachment, node));
  });

  it("matches perimeterPorts locals via resolve for legacy ids", () => {
    const node = makeNode(100, 40);
    for (const port of perimeterPorts(node)) {
      const resolved = resolvePortWorld(node, port.id);
      expect(resolved.position).toEqual(mapLocalToWorld(port.local, node));
    }
  });

  it("falls back to getPorts for exotic plugin port ids", () => {
    const node = makeNode(80, 60);
    const exotic = [{ id: "custom", local: { x: 40, y: 0 } }];
    const resolved = resolvePortWorld(node, "custom", () => exotic, {
      outwardNormal: () => ({ x: 0, y: -1 }),
    });
    expect(resolved.position).toEqual(mapLocalToWorld({ x: 40, y: 0 }, node));
  });
});

describe("portWorldTangent — parametric and outline", () => {
  it("uses AABB outward normals for parametric edge ports", () => {
    const node = makeNode(80, 60);
    const cases: Array<{ id: string; expectX: number; expectY: number }> = [
      { id: encodeParametricPortId("n", 0.25), expectX: 0, expectY: -1 },
      { id: encodeParametricPortId("e", 0.25), expectX: 1, expectY: 0 },
      { id: encodeParametricPortId("s", 0.25), expectX: 0, expectY: 1 },
      { id: encodeParametricPortId("w", 0.25), expectX: -1, expectY: 0 },
    ];
    for (const c of cases) {
      const port = resolvePortDefinition(node, c.id);
      const tangent = portWorldTangent(node, port);
      expect(tangent.x).toBeCloseTo(c.expectX, 10);
      expect(tangent.y).toBeCloseTo(c.expectY, 10);
    }
  });

  it("prefers outline outwardNormal when provided", () => {
    const node = makeNode(80, 60);
    const port = resolvePortDefinition(node, encodeParametricPortId("e", 0.25));
    const tangent = portWorldTangent(node, port, port.local, () => ({ x: 0, y: -1 }));
    expect(tangent.x).toBeCloseTo(0, 10);
    expect(tangent.y).toBeCloseTo(-1, 10);
  });
});
