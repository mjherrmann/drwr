/**
 * Batch corner-radius command tests (including reduce-path undo).
 */

import { describe, expect, it } from "vitest";

import {
  DiagramEngine,
  DocumentStore,
  asNodeId,
  createEmptyDocument,
  createNodeRecord,
  isReduceCommand,
} from "@drwr/core";

import {
  applyCornerRadiusPayload,
  getCornerRadius,
} from "../shapes/cornerRadius";
import {
  createBatchUpdateRectangleCornerRadiusCommand,
  createUpdateRectangleCornerRadiusCommand,
} from "./cornerRadiusCommand";

describe("createBatchUpdateRectangleCornerRadiusCommand", () => {
  it("applies and undoes radius for listed nodes only", () => {
    const store = new DocumentStore(createEmptyDocument());
    const n1 = createNodeRecord({
      id: asNodeId("n1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    const n2 = createNodeRecord({
      id: asNodeId("n2"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    applyCornerRadiusPayload(n1, { cornerRadius: 4 });
    applyCornerRadiusPayload(n2, { cornerRadius: 4 });
    store.addNode(n1);
    store.addNode(n2);

    const cmd = createBatchUpdateRectangleCornerRadiusCommand(store, [
      { nodeId: asNodeId("n1"), newRadius: 12 },
    ]);
    expect(cmd.isNoOp()).toBe(false);
    expect(isReduceCommand(cmd)).toBe(true);
    cmd.apply(store);

    expect(getCornerRadius(store.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!)).toBe(
      12,
    );
    expect(getCornerRadius(store.getDocument().nodes.find((n) => n.id === asNodeId("n2"))!)).toBe(
      4,
    );

    cmd.revert(store);
    expect(getCornerRadius(store.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!)).toBe(
      4,
    );
  });

  it("is no-op for empty entries", () => {
    const store = new DocumentStore(createEmptyDocument());
    expect(createBatchUpdateRectangleCornerRadiusCommand(store, []).isNoOp()).toBe(true);
  });

  it("reduce emits style patches without mutating the store", () => {
    const store = new DocumentStore(createEmptyDocument());
    const n1 = createNodeRecord({
      id: asNodeId("n1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    applyCornerRadiusPayload(n1, { cornerRadius: 4 });
    store.addNode(n1);
    const cmd = createUpdateRectangleCornerRadiusCommand(store, asNodeId("n1"), 12);
    const before = structuredClone(store.getDocument());
    const batch = cmd.reduce(before);
    expect(batch.patches).toHaveLength(1);
    expect(batch.patches[0]?.type).toBe("node:styled");
    expect(store.getDocument()).toEqual(before);
    expect(getCornerRadius(n1)).toBe(4);
  });

  it("engine reduce path undoes adapter radius via syncAdapterEffects", () => {
    const engine = new DiagramEngine();
    const n1 = createNodeRecord({
      id: asNodeId("n1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
    });
    applyCornerRadiusPayload(n1, { cornerRadius: 4 });
    engine.documentStore.addNode(n1);

    const cmd = createUpdateRectangleCornerRadiusCommand(
      engine.documentStore,
      asNodeId("n1"),
      12,
    );
    engine.execute(cmd);
    expect(getCornerRadius(engine.documentStore.getDocument().nodes[0]!)).toBe(12);

    engine.undo();
    expect(getCornerRadius(engine.documentStore.getDocument().nodes[0]!)).toBe(4);

    engine.redo();
    expect(getCornerRadius(engine.documentStore.getDocument().nodes[0]!)).toBe(12);
  });
});
