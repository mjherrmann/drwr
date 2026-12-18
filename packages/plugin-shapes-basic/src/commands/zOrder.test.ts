/**
 * Basic-shapes z-order factories re-export core stack-order commands.
 * Behavioral coverage lives in `@drwr/core` (`commands/zOrder.test.ts`).
 */
import { describe, expect, it } from "vitest";

import {
  DocumentStore,
  asNodeId,
  createEmptyDocument,
  createNodeRecord,
  sortedSceneItemsForRender,
} from "@drwr/core";

import { createSendToBackCommand } from "./zOrder";

describe("basic shapes z-order re-exports", () => {
  it("send-to-back moves a node to the start of the shared paint stack", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("n0"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        zIndex: 1,
      }),
    );

    const cmd = createSendToBackCommand(store, asNodeId("n1"));
    expect(cmd).not.toBeNull();
    cmd!.apply(store);

    const order = sortedSceneItemsForRender(store.getDocument()).map((item) =>
      item.kind === "node" ? String(item.node.id) : String(item.connector.id),
    );
    expect(order[0]).toBe("n1");
  });
});
