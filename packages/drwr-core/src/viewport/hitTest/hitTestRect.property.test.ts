import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { boundingBoxOfPoints } from "../../geometry/rect";
import { getTransformedCorners } from "../../geometry/transform";
import { rectsIntersect } from "./rectHitTest";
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

describe("Property 1: Marquee intersects rule", () => {
  it("includes a node iff its transformed AABB intersects the selection rect", () => {
    fc.assert(
      fc.property(
        finite(0, 200),
        finite(0, 200),
        finite(20, 120),
        finite(20, 120),
        finite(0, 300),
        finite(0, 300),
        finite(10, 120),
        finite(10, 120),
        (nx, ny, nw, nh, rx, ry, rw, rh) => {
          const node = createNodeRecord({
            id: asNodeId("n"),
            type: "platform.testRect",
            bounds: { x: nx, y: ny, width: nw, height: nh },
          });
          const doc = {
            id: asDocumentId("d"),
            name: "t",
            version: 1,
            viewport: { panX: 0, panY: 0, zoom: 1 },
            grid: { gridUnitPx: 16, snapEnabled: true },
            connectors: [],
            nodes: [node],
          };
          const rect = { x: rx, y: ry, width: rw, height: rh };
          const aabb = boundingBoxOfPoints(getTransformedCorners(node));
          const expected = rectsIntersect(aabb, rect);
          const result = hitTester().hitTestRect(rect, doc);
          expect(result.nodeIds.includes(asNodeId("n"))).toBe(expected);
        },
      ),
    );
  });
});
