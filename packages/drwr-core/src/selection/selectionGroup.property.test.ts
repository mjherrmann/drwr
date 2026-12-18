/**
 * Correctness properties 1–6 for persistent Selection_Groups.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DiagramEngine } from "../engine";
import {
  createGroupSelectionCommand,
  createUngroupSelectionCommand,
  createMoveNodesCommand,
} from "../history";
import { DocumentSerializer } from "../persistence/DocumentSerializer";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { createTestRectNodeType } from "../render/testRect";
import { outermostGroupIdForLeaf } from "../selection/selectionUtils";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asGroupId,
  asNodeId,
  type GroupId,
  type SelectionGroupRecord,
} from "../types";

const NODE_TYPE = "platform.testRect";

function addNode(engine: DiagramEngine, id: string, x: number): void {
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId(id),
      type: NODE_TYPE,
      bounds: { x, y: 0, width: 20, height: 20 },
    }),
  );
}

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine({ document: createEmptyDocument() });
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  return engine;
}

function makeSerializer(): DocumentSerializer {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  return new DocumentSerializer(nodeRegistry, new DefaultConnectorRegistry());
}

describe("Selection group correctness properties", () => {
  it("Property 1: Persistence of membership across unrelated edit and save/load", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    addNode(engine, "n2", 40);
    addNode(engine, "n3", 80);
    const selection = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(selection);
    engine.execute(createGroupSelectionCommand(engine.documentStore, selection));
    const before = engine.documentStore.getDocument().groups![0]!;

    engine.execute(
      createMoveNodesCommand([
        {
          nodeId: asNodeId("n3"),
          previousBounds: { x: 80, y: 0, width: 20, height: 20 },
          nextBounds: { x: 120, y: 10, width: 20, height: 20 },
        },
      ]),
    );

    const afterEdit = engine.documentStore.getDocument().groups!.find((g) => g.id === before.id)!;
    expect(afterEdit.id).toBe(before.id);
    expect(afterEdit.memberRefs).toEqual(before.memberRefs);

    const json = makeSerializer().serialize(engine.documentStore.getDocument());
    const loaded = makeSerializer().deserialize(json);
    const afterLoad = loaded.groups!.find((g) => g.id === before.id)!;
    expect(afterLoad.id).toBe(before.id);
    expect(afterLoad.memberRefs).toEqual(before.memberRefs);
  });

  it("Property 2: Group creates unit selection", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 5 }), (count) => {
        const engine = makeEngine();
        const nodeIds = Array.from({ length: count }, (_, i) => {
          addNode(engine, `n${i}`, i * 40);
          return asNodeId(`n${i}`);
        });
        const selection = { nodeIds, connectorIds: [] as const, groupIds: [] as const };
        engine.setSelection(selection);
        engine.execute(createGroupSelectionCommand(engine.documentStore, selection));
        const groups = engine.documentStore.getDocument().groups ?? [];
        expect(groups).toHaveLength(1);
        expect(engine.getSelection()).toEqual({
          nodeIds: [],
          connectorIds: [],
          groupIds: [groups[0]!.id],
        });
        expect(groups[0]!.memberRefs).toHaveLength(count);
      }),
      { numRuns: 8 },
    );
  });

  it("Property 3: Ungroup is top-layer only", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    addNode(engine, "n2", 40);
    addNode(engine, "n3", 80);
    const innerSel = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(innerSel);
    engine.execute(createGroupSelectionCommand(engine.documentStore, innerSel));
    const innerId = engine.getSelection().groupIds[0]!;

    const outerSel = {
      nodeIds: [asNodeId("n3")],
      connectorIds: [] as const,
      groupIds: [innerId],
    };
    engine.setSelection(outerSel);
    engine.execute(createGroupSelectionCommand(engine.documentStore, outerSel));
    const outerId = engine.getSelection().groupIds[0]!;

    engine.execute(
      createUngroupSelectionCommand(engine.documentStore, engine.getSelection()),
    );

    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups.some((g) => g.id === outerId)).toBe(false);
    expect(groups.some((g) => g.id === innerId)).toBe(true);
    expect(engine.getSelection()).toEqual({
      nodeIds: [asNodeId("n3")],
      connectorIds: [],
      groupIds: [innerId],
    });
  });

  it("Property 4: Promotion selects outermost group", () => {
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
        { kind: "group", id: inner.id },
        { kind: "node", id: asNodeId("n3") },
      ],
    };
    engine.documentStore.addGroup(inner);
    engine.documentStore.addGroup(outer);

    const doc = engine.documentStore.getDocument();
    expect(outermostGroupIdForLeaf(doc, { kind: "node", id: asNodeId("n1") })).toBe(
      outer.id as GroupId,
    );
    expect(outermostGroupIdForLeaf(doc, { kind: "node", id: asNodeId("n3") })).toBe(
      outer.id as GroupId,
    );
  });

  it("Property 5: Undo restores membership and selection", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    addNode(engine, "n2", 40);
    const previous = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(previous);
    engine.execute(createGroupSelectionCommand(engine.documentStore, previous));
    const groupId = engine.getSelection().groupIds[0]!;
    expect(engine.documentStore.getGroup(groupId)).toBeDefined();

    engine.undo();
    expect(engine.documentStore.getGroup(groupId)).toBeUndefined();
    expect(engine.getSelection()).toEqual(previous);

    engine.redo();
    expect(engine.documentStore.getGroup(groupId)).toBeDefined();
    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [groupId],
    });
  });

  it("Property 6: Orphan cleanup removes empty groups", () => {
    const engine = makeEngine();
    addNode(engine, "n1", 0);
    addNode(engine, "n2", 40);
    const group: SelectionGroupRecord = {
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    engine.documentStore.addGroup(group);
    engine.documentStore.removeNode(asNodeId("n1"));
    engine.documentStore.removeNode(asNodeId("n2"));
    engine.documentStore.pruneEmptyGroups();
    expect(engine.documentStore.getDocument().groups ?? []).toEqual([]);
  });
});
