/**
 * FlipSelectionCommand — apply/revert cycle, isNoOp, single-node rotation.
 */

import { describe, expect, it } from "vitest";

import { DocumentStore, createNodeRecord, createEmptyDocument } from "../store";
import { asNodeId } from "../types";
import { FlipSelectionCommand, createFlipSelectionCommand } from "./FlipSelectionCommand";

const NODE_TYPE = "basic.square";

function makeStore() {
  return new DocumentStore(createEmptyDocument());
}

describe("FlipSelectionCommand", () => {
  it("apply + revert restores original state", () => {
    const store = makeStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: NODE_TYPE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
        rotation: 45,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: NODE_TYPE,
        bounds: { x: 60, y: 0, width: 20, height: 20 },
        rotation: 90,
      }),
    );

    const before = structuredClone(store.getDocument());

    const selection = {
      nodeIds: [asNodeId("a"), asNodeId("b")],
      connectorIds: [],
      groupIds: [],
    };

    const cmd = createFlipSelectionCommand(store, selection, "horizontal");
    cmd.apply(store);

    // After apply, at least one node should have changed
    const after = store.getDocument();
    const nodeA = after.nodes.find((n) => n.id === asNodeId("a"))!;
    expect(nodeA.bounds.x).not.toBe(0);

    cmd.revert(store);

    const restored = store.getDocument();
    expect(restored.nodes).toEqual(before.nodes);
  });

  it("isNoOp returns true for empty selection", () => {
    const cmd = new FlipSelectionCommand("horizontal", [], []);
    expect(cmd.isNoOp()).toBe(true);
  });

  it("isNoOp returns false with entries", () => {
    const cmd = new FlipSelectionCommand(
      "horizontal",
      [
        {
          nodeId: asNodeId("a"),
          previousBounds: { x: 0, y: 0, width: 20, height: 20 },
          nextBounds: { x: 60, y: 0, width: 20, height: 20 },
          previousRotation: 0,
          nextRotation: 0,
        },
      ],
      [],
    );
    expect(cmd.isNoOp()).toBe(false);
  });

  it("single-node: only rotation changes on apply, bounds position unchanged", () => {
    const store = makeStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("solo"),
        type: NODE_TYPE,
        bounds: { x: 10, y: 20, width: 30, height: 40 },
        rotation: 45,
      }),
    );

    const selection = {
      nodeIds: [asNodeId("solo")],
      connectorIds: [],
      groupIds: [],
    };

    const cmd = createFlipSelectionCommand(store, selection, "horizontal");
    cmd.apply(store);

    const node = store.getDocument().nodes.find((n) => n.id === asNodeId("solo"))!;
    // Single node: position unchanged (AABB center = node center → dx=0)
    expect(node.bounds.x).toBe(10);
    expect(node.bounds.y).toBe(20);
    expect(node.bounds.width).toBe(30);
    expect(node.bounds.height).toBe(40);
    // Rotation changed: horizontal flip → (360 - 45) % 360 = 315
    expect(node.rotation).toBe(315);
  });

  it("single-node vertical flip changes rotation only", () => {
    const store = makeStore();
    store.addNode(
      createNodeRecord({
        id: asNodeId("solo"),
        type: NODE_TYPE,
        bounds: { x: 5, y: 5, width: 20, height: 20 },
        rotation: 30,
      }),
    );

    const selection = {
      nodeIds: [asNodeId("solo")],
      connectorIds: [],
      groupIds: [],
    };

    const cmd = createFlipSelectionCommand(store, selection, "vertical");
    cmd.apply(store);

    const node = store.getDocument().nodes.find((n) => n.id === asNodeId("solo"))!;
    expect(node.bounds.x).toBe(5);
    expect(node.bounds.y).toBe(5);
    // Vertical flip: (360 - 30) % 360 = 330 — same formula as horizontal to keep text readable
    expect(node.rotation).toBe(330);
  });
});
