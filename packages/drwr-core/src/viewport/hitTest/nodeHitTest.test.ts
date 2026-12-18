import { describe, expect, it } from "vitest";

import { SHAPE_HOVER_SLOP_PX } from "../../config";
import { createNodeRecord, DocumentStore, createEmptyDocument } from "../../store";
import { asNodeId } from "../../types";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "../../render/testRect";
import { DefaultNodeRegistry } from "../../plugins";
import { screenSizeToWorld } from "../../geometry";

import {
  findTopmostNodeInHoverBand,
  nodeHoverBandHitTest,
  nodePerimeterDistanceWorld,
} from "./nodeHitTest";

function makeFixture() {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    }),
  );
  return { doc: store.getDocument(), nodeRegistry };
}

describe("nodeHoverBandHitTest", () => {
  it("includes pointers just outside the shape outline within hover slop", () => {
    const { doc, nodeRegistry } = makeFixture();
    const node = doc.nodes[0]!;
    const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, 1);
    const outsideEast = { x: 80 + slop * 0.5, y: 40 };

    expect(nodeHoverBandHitTest(node, outsideEast, slop, nodeRegistry)).toBe(true);
    expect(nodePerimeterDistanceWorld(node, outsideEast, nodeRegistry)).toBeLessThanOrEqual(slop);
  });

  it("excludes pointers beyond the hover slop band", () => {
    const { doc, nodeRegistry } = makeFixture();
    const node = doc.nodes[0]!;
    const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, 1);
    const farOutside = { x: 80 + slop + 2, y: 40 };

    expect(nodeHoverBandHitTest(node, farOutside, slop, nodeRegistry)).toBe(false);
  });

  it("findTopmostNodeInHoverBand respects z-order", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 20, y: 20, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();
    const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, 1);
    const outsideTopEast = { x: 100 + slop * 0.5, y: 60 };

    expect(findTopmostNodeInHoverBand(doc, nodeRegistry, outsideTopEast, slop)?.id).toBe(
      asNodeId("top"),
    );
  });
});
