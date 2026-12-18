import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { mapLocalToWorld, pointInTransformedRect } from "../../geometry";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../../plugins";
import { createNodeRecord } from "../../store";
import { asDocumentId, asNodeId } from "../../types";
import { DefaultHitTester } from "./HitTester";
import { createTestRectNodeType } from "../../render/testRect";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function hitTester(): DefaultHitTester {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  return new DefaultHitTester(nodeRegistry, new DefaultConnectorRegistry());
}

describe("Property 6: Hit test z-order", () => {
  it("returns the highest zIndex node at a point", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20 }), fc.integer({ min: 21, max: 40 }), (lowZ, highZ) => {
        const testerInstance = hitTester();
        const doc = {
          id: asDocumentId("d"),
          name: "t",
          version: 1,
          viewport: { panX: 0, panY: 0, zoom: 1 },
          grid: { gridUnitPx: 16, snapEnabled: true },
          connectors: [],
          nodes: [
            createNodeRecord({
              id: asNodeId("low"),
              type: "platform.testRect",
              bounds: { x: 0, y: 0, width: 100, height: 100 },
              zIndex: lowZ,
            }),
            createNodeRecord({
              id: asNodeId("high"),
              type: "platform.testRect",
              bounds: { x: 0, y: 0, width: 100, height: 100 },
              zIndex: highZ,
            }),
          ],
        };
        const hit = testerInstance.hitTest({ x: 50, y: 50 }, doc);
        expect(hit).toEqual({ kind: "node", nodeId: asNodeId("high") });
      }),
    );
  });
});

describe("Property 7: Transformed hit containment", () => {
  it("world points inside the transformed rect are hits", () => {
    fc.assert(
      fc.property(
        finite(0.01, 0.99),
        finite(0.01, 0.99),
        finite(0, 359),
        (lx, ly, rotation) => {
          const node = createNodeRecord({
            id: asNodeId("n"),
            type: "platform.testRect",
            bounds: { x: 10, y: 20, width: 80, height: 40 },
            rotation,
            scaleX: 1.5,
            scaleY: 0.8,
          });
          const local = {
            x: lx * node.bounds.width,
            y: ly * node.bounds.height,
          };
          const world = mapLocalToWorld(local, node);
          expect(pointInTransformedRect(world, node)).toBe(true);
          const testerInstance = hitTester();
          const doc = {
            id: asDocumentId("d"),
            name: "t",
            version: 1,
            viewport: { panX: 0, panY: 0, zoom: 1 },
            grid: { gridUnitPx: 16, snapEnabled: true },
            connectors: [],
            nodes: [node],
          };
          expect(testerInstance.hitTest(world, doc)?.kind).toBe("node");
        },
      ),
    );
  });
});
