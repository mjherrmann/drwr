/**
 * Edit_Gate: style/label refuse while locked; delete remains allowed.
 */

import { describe, expect, it } from "vitest";

import {
  createBatchUpdateNodeStyleCommand,
  createSetNodeLabelTextCommand,
  createUpdateNodeStyleCommand,
} from "../commands";
import { DiagramEngine } from "../engine";
import {
  createDeleteSelectionCommand,
  createLockSelectionCommand,
  createUnlockSelectionCommand,
} from "../history";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import { asNodeId } from "../types";

const NODE_TYPE = "platform.testRect";

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine({ document: createEmptyDocument() });
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  return engine;
}

function addNode(engine: DiagramEngine, id: string, x = 0): void {
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId(id),
      type: NODE_TYPE,
      bounds: { x, y: 0, width: 40, height: 40 },
    }),
  );
}

function lockNode(engine: DiagramEngine, id: string): void {
  const selection = {
    nodeIds: [asNodeId(id)],
    connectorIds: [] as const,
    groupIds: [] as const,
  };
  engine.setSelection(selection);
  const command = createLockSelectionCommand(engine.documentStore, selection);
  expect(command).not.toBeNull();
  engine.execute(command!);
}

describe("Edit_Gate style and label", () => {
  it("refuses style and label mutations while locked", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    lockNode(engine, "n1");

    const store = engine.documentStore;
    const nodeId = asNodeId("n1");
    const before = store.getDocument().nodes[0]!;

    const styleCmd = createUpdateNodeStyleCommand(store, nodeId, { fill: "#ff0000" });
    expect(styleCmd.isNoOp?.(store)).toBe(true);
    engine.execute(styleCmd);
    expect(store.getDocument().nodes[0]!.style.fill).toBe(before.style.fill);

    const batch = createBatchUpdateNodeStyleCommand(store, [
      { nodeId, patch: { stroke: "#00ff00" } },
    ]);
    expect(batch.isNoOp()).toBe(true);
    engine.execute(batch);
    expect(store.getDocument().nodes[0]!.style.stroke).toBe(before.style.stroke);

    const labelCmd = createSetNodeLabelTextCommand(store, nodeId, "locked");
    expect(labelCmd.isNoOp?.(store)).toBe(true);
    engine.execute(labelCmd);
    expect(store.getDocument().nodes[0]!.label.text).toBe(before.label.text);

    expect(engine.commandHistory.pastCount).toBe(1); // lock only
  });

  it("allows style after unlock", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    lockNode(engine, "n1");

    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    const styleCmd = createUpdateNodeStyleCommand(
      engine.documentStore,
      asNodeId("n1"),
      { fill: "#abcdef" },
    );
    expect(styleCmd.isNoOp?.(engine.documentStore)).toBe(false);
    engine.execute(styleCmd);
    expect(engine.documentStore.getDocument().nodes[0]!.style.fill).toBe("#abcdef");
  });

  it("allows delete while locked", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    lockNode(engine, "n1");

    // Delete via leaf id while the node sits inside a locked unit (Edit_Gate must not block).
    const leafSelection = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    const deleteCmd = createDeleteSelectionCommand(
      engine.documentStore,
      leafSelection,
      engine.pluginHost.nodeRegistry,
    );
    expect(deleteCmd.isNoOp()).toBe(false);
    engine.execute(deleteCmd);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);
    expect(engine.documentStore.getDocument().groups ?? []).toHaveLength(0);
  });
});
