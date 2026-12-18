import { describe, expect, it } from "vitest";

import {
  asNodeId,
  DefaultNodeRegistry,
  perimeterPorts,
  resolvePortWorldFromRegistry,
} from "@drwr/core";

import { createBasicShapeNodeTypes } from "../shapes";
import { parallelogramVertices } from "../shapes/parallelogram";
import { FLAT_TOP_START_ANGLE, regularPolygonVertices } from "../shapes/regularPolygon";
import { projectPolygonAttachment } from "./polygonOutline";

const POLYGON_TYPES = [
  "diamond",
  "parallelogram",
  "triangle",
  "pentagon",
  "hexagon",
  "octagon",
] as const;

function ringFor(typeId: (typeof POLYGON_TYPES)[number], w: number, h: number) {
  switch (typeId) {
    case "diamond":
      return [
        { x: w / 2, y: 0 },
        { x: w, y: h / 2 },
        { x: w / 2, y: h },
        { x: 0, y: h / 2 },
      ];
    case "parallelogram":
      return parallelogramVertices(w, h);
    case "triangle":
      return [
        { x: w / 2, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ];
    case "pentagon":
      return regularPolygonVertices(w, h, 5);
    case "hexagon":
      return regularPolygonVertices(w, h, 6, FLAT_TOP_START_ANGLE(6));
    case "octagon":
      return regularPolygonVertices(w, h, 8, FLAT_TOP_START_ANGLE(8));
  }
}

function distToRing(point: { x: number; y: number }, ring: readonly { x: number; y: number }[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const apx = point.x - a.x;
    const apy = point.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq < 1e-12 ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    best = Math.min(best, Math.hypot(point.x - px, point.y - py));
  }
  return best;
}

describe("polygon perimeter connector attachment", () => {
  const registry = new DefaultNodeRegistry();
  for (const def of createBasicShapeNodeTypes()) {
    registry.register(def);
  }

  it.each(POLYGON_TYPES)(
    "%s: every AABB marker projects onto the outline and normals point outward",
    (typeId) => {
      const def = registry.get(typeId)!;
      expect(def.projectPortAttachment).toBeTypeOf("function");
      expect(def.portOutwardNormal).toBeTypeOf("function");

      const node = def.createDefault({
        id: asNodeId(`${typeId}-attach`),
        bounds: { x: 10, y: 20, width: 100, height: 100 },
      });
      const ring = ringFor(typeId, 100, 100);
      const center = { x: 50, y: 50 };

      for (const port of perimeterPorts(node)) {
        const attachment = def.projectPortAttachment!(node, port.local);
        expect(distToRing(attachment, ring)).toBeLessThan(0.6);

        const normal = def.portOutwardNormal!(node, attachment)!;
        const away =
          (attachment.x - center.x) * normal.x + (attachment.y - center.y) * normal.y;
        expect(away).toBeGreaterThan(0);

        const world = resolvePortWorldFromRegistry(registry, node, port.id);
        expect(world.position.x).toBeCloseTo(10 + attachment.x, 5);
        expect(world.position.y).toBeCloseTo(20 + attachment.y, 5);
        // World tangent must also point away from the node center.
        const worldCenter = { x: 10 + 50, y: 20 + 50 };
        const worldAway =
          (world.position.x - worldCenter.x) * world.tangent.x +
          (world.position.y - worldCenter.y) * world.tangent.y;
        expect(worldAway).toBeGreaterThan(0);
      }
    },
  );

  it("shared projectPolygonAttachment matches type-owned handlers", () => {
    const def = registry.get("octagon")!;
    const node = def.createDefault({
      id: asNodeId("oct"),
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    const marker = { x: 0, y: 0 };
    const viaType = def.projectPortAttachment!(node, marker);
    const viaShared = projectPolygonAttachment(
      marker,
      { x: 40, y: 40 },
      ringFor("octagon", 80, 80),
    );
    expect(viaType).toEqual(viaShared);
  });

  it.each(["hexagon", "octagon"] as const)(
    "%s offer set projects onto every silhouette vertex",
    (typeId) => {
      const def = registry.get(typeId)!;
      const node = def.createDefault({
        id: asNodeId(`${typeId}-corners`),
        bounds: { x: 0, y: 0, width: 96, height: 96 },
      });
      const ring = ringFor(typeId, 96, 96);
      const ports = def.getPorts(node, { effectiveGridUnit: 16 });

      for (const vertex of ring) {
        const nearVertex = ports.some((port) => {
          const attachment = def.projectPortAttachment!(node, port.local);
          return Math.hypot(attachment.x - vertex.x, attachment.y - vertex.y) < 0.75;
        });
        expect(nearVertex).toBe(true);
      }
    },
  );
});
