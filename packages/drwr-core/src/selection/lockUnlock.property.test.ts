/**
 * Correctness properties 1–6 for selection lock / unlock.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  createBatchUpdateNodeStyleCommand,
  createSetNodeLabelTextCommand,
  createUpdateNodeStyleCommand,
} from "../commands";
import { DiagramEngine } from "../engine";
import {
  createLockSelectionCommand,
  createUnlockSelectionCommand,
} from "../history";
import {
  isLockedUnitSelection,
  selectionTouchesLockedContent,
} from "../selection/lockGates";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asGroupId,
  asNodeId,
  type SelectionGroupRecord,
} from "../types";

const NODE_TYPE = "platform.testRect";

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine({ document: createEmptyDocument() });
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  return engine;
}

function addNode(engine: DiagramEngine, id: string, x: number): void {
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId(id),
      type: NODE_TYPE,
      bounds: { x, y: 0, width: 20, height: 20 },
    }),
  );
}

describe("Selection lock correctness properties", () => {
  it("Property 1: Multi lock is group-then-lock in one undo", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 5 }), (count) => {
        const engine = makeEngine();
        const nodeIds = Array.from({ length: count }, (_, i) => {
          const id = `n${i}`;
          addNode(engine, id, i * 40);
          return asNodeId(id);
        });
        const previous = {
          nodeIds,
          connectorIds: [] as const,
          groupIds: [] as const,
        };
        engine.setSelection(previous);
        const command = createLockSelectionCommand(engine.documentStore, previous);
        expect(command).not.toBeNull();
        engine.execute(command!);

        const groups = engine.documentStore.getDocument().groups ?? [];
        expect(groups).toHaveLength(1);
        expect(groups[0]!.locked).toBe(true);
        expect(groups[0]!.memberRefs).toHaveLength(count);
        expect(engine.commandHistory.pastCount).toBe(1);

        engine.undo();
        expect(engine.documentStore.getDocument().groups ?? []).toEqual([]);
        expect(engine.getSelection()).toEqual(previous);
      }),
      { numRuns: 10 },
    );
  });

  it("Property 2: Single lock without second item", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), (x) => {
        const engine = makeEngine();
        addNode(engine, "n1", x * 10);
        const selection = {
          nodeIds: [asNodeId("n1")],
          connectorIds: [] as const,
          groupIds: [] as const,
        };
        const command = createLockSelectionCommand(engine.documentStore, selection);
        expect(command).not.toBeNull();
        engine.execute(command!);
        const groups = engine.documentStore.getDocument().groups ?? [];
        expect(groups).toHaveLength(1);
        expect(groups[0]!.memberRefs).toEqual([{ kind: "node", id: asNodeId("n1") }]);
        expect(groups[0]!.locked).toBe(true);
      }),
      { numRuns: 8 },
    );
  });

  it("Property 3: Unlock ungroups top layer only", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    addNode(engine, "n2", 40);
    addNode(engine, "n3", 80);
    const inner: SelectionGroupRecord = {
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    const outer: SelectionGroupRecord = {
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: asGroupId("g-inner") },
        { kind: "node", id: asNodeId("n3") },
      ],
      locked: true,
      createdByLock: true,
    };
    engine.documentStore.addGroup(inner);
    engine.documentStore.addGroup(outer);
    engine.setSelection({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g-outer")],
    });

    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups.map((g) => g.id)).toEqual([asGroupId("g-inner")]);
    expect(engine.getSelection().groupIds).toEqual([asGroupId("g-inner")]);
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n3")]);
  });

  it("Property 4: Edit rejected while locked; style succeeds after unlock", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    const selection = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.execute(createLockSelectionCommand(engine.documentStore, selection)!);
    expect(
      selectionTouchesLockedContent(engine.getSelection(), engine.documentStore.getDocument()),
    ).toBe(true);

    const store = engine.documentStore;
    expect(
      createUpdateNodeStyleCommand(store, asNodeId("n1"), { fill: "#f00" }).isNoOp?.(store),
    ).toBe(true);
    expect(
      createBatchUpdateNodeStyleCommand(store, [
        { nodeId: asNodeId("n1"), patch: { stroke: "#0f0" } },
      ]).isNoOp(),
    ).toBe(true);
    expect(
      createSetNodeLabelTextCommand(store, asNodeId("n1"), "x").isNoOp?.(store),
    ).toBe(true);

    engine.execute(
      createUnlockSelectionCommand(store, engine.getSelection())!,
    );
    const style = createUpdateNodeStyleCommand(store, asNodeId("n1"), { fill: "#abc" });
    expect(style.isNoOp?.(store)).toBe(false);
    engine.execute(style);
    expect(store.getDocument().nodes[0]!.style.fill).toBe("#abc");
  });

  it("Property 6: Control enablement mirrors factories", () => {
    const engine = makeEngine();
    const empty = { nodeIds: [] as const, connectorIds: [] as const, groupIds: [] as const };
    expect(createLockSelectionCommand(engine.documentStore, empty)).toBeNull();
    expect(createUnlockSelectionCommand(engine.documentStore, empty)).toBeNull();

    addNode(engine, "n1", 0);
    const single = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    expect(createLockSelectionCommand(engine.documentStore, single)).not.toBeNull();
    expect(createUnlockSelectionCommand(engine.documentStore, single)).toBeNull();
    expect(isLockedUnitSelection(single, engine.documentStore.getDocument())).toBe(false);

    engine.execute(createLockSelectionCommand(engine.documentStore, single)!);
    const locked = engine.getSelection();
    expect(isLockedUnitSelection(locked, engine.documentStore.getDocument())).toBe(true);
    expect(createLockSelectionCommand(engine.documentStore, locked)).toBeNull();
    expect(createUnlockSelectionCommand(engine.documentStore, locked)).not.toBeNull();
  });
});
