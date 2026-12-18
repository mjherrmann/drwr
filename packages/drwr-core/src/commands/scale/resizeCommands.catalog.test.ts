import { describe, expect, it } from "vitest";

import {
  ResizeNodeCommand,
  SetNodeScaleCommand,
  createResizeNodeCommand,
  createSetNodeScaleCommand,
} from "../index";
import { createEmptyDocument, createNodeRecord, DocumentStore } from "../../store";
import { asNodeId } from "../../types";

describe("resize command catalog", () => {
  it("keeps SetNodeScaleCommand available alongside ResizeNodeCommand", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 100, height: 80 },
      }),
    );

    const scaleCmd = createSetNodeScaleCommand(store, asNodeId("n1"), 1.5, 1.5, "both");
    expect(scaleCmd).toBeInstanceOf(SetNodeScaleCommand);
    expect(scaleCmd.kind).toBe("scaleNode");

    const resizeCmd = createResizeNodeCommand(
      store,
      asNodeId("n1"),
      { scaleX: 1.25, scaleY: 1.1, boundsX: 10, boundsY: 20 },
      "both",
    );
    expect(resizeCmd).toBeInstanceOf(ResizeNodeCommand);
    expect(resizeCmd.kind).toBe("resizeNode");
  });
});
