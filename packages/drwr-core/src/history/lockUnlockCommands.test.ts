/**
 * LockSelectionCommand / UnlockSelectionCommand apply, revert, and selection.
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine } from "../engine";
import {
  createLockSelectionCommand,
  createUnlockSelectionCommand,
} from "./index";
import { DocumentSerializer } from "../persistence/DocumentSerializer";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
  type SelectionGroupRecord,
} from "../types";

const NODE_TYPE = "platform.testRect";

const CONNECTOR_STYLE = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid" as const,
  opacity: 1,
};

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
      bounds: { x, y: 0, width: 20, height: 20 },
    }),
  );
}

function addConnector(engine: DiagramEngine, id: string, source: string, target: string): void {
  const connector: ConnectorRecord = {
    id: asConnectorId(id),
    type: "line",
    source: { kind: "port" as const, nodeId: asNodeId(source) },
    target: { kind: "port" as const, nodeId: asNodeId(target) },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: CONNECTOR_STYLE,
  };
  engine.documentStore.addConnector(connector);
}

describe("LockSelectionCommand", () => {
  it("group-then-locks multi-select in one undoable step", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const previous = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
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
    expect(groups[0]!.createdByLock).toBe(true);
    expect(groups[0]!.memberRefs).toHaveLength(2);
    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [groups[0]!.id],
    });

    engine.undo();
    expect(engine.documentStore.getDocument().groups ?? []).toEqual([]);
    expect(engine.getSelection()).toEqual(previous);
  });

  it("locks a single node without requiring a second item", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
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
    expect(groups[0]!.createdByLock).toBe(true);
  });

  it("locks a single connector without a second item", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    addConnector(engine, "c1", "n1", "n2");
    const selection = {
      nodeIds: [] as const,
      connectorIds: [asConnectorId("c1")],
      groupIds: [] as const,
    };
    const command = createLockSelectionCommand(engine.documentStore, selection);
    expect(command).not.toBeNull();
    engine.execute(command!);
    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups[0]!.memberRefs).toEqual([{ kind: "connector", id: asConnectorId("c1") }]);
    expect(groups[0]!.locked).toBe(true);
  });

  it("locks an existing unlocked group in place", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const group: SelectionGroupRecord = {
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    engine.documentStore.addGroup(group);
    const selection = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [group.id],
    };
    const command = createLockSelectionCommand(engine.documentStore, selection);
    expect(command).not.toBeNull();
    engine.execute(command!);
    const after = engine.documentStore.getGroup(group.id)!;
    expect(after.locked).toBe(true);
    expect(after.createdByLock).toBe(false);
    expect(engine.documentStore.getDocument().groups).toHaveLength(1);
  });

  it("returns null for empty or already locked selections", () => {
    const engine = makeEngine();
    expect(
      createLockSelectionCommand(engine.documentStore, {
        nodeIds: [],
        connectorIds: [],
        groupIds: [],
      }),
    ).toBeNull();

    addNode(engine, "n1");
    const locked: SelectionGroupRecord = {
      id: asGroupId("g1"),
      memberRefs: [{ kind: "node", id: asNodeId("n1") }],
      locked: true,
    };
    engine.documentStore.addGroup(locked);
    expect(
      createLockSelectionCommand(engine.documentStore, {
        nodeIds: [],
        connectorIds: [],
        groupIds: [locked.id],
      }),
    ).toBeNull();
  });
});

describe("UnlockSelectionCommand", () => {
  it("ungroups top layer only; nested groups stay", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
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
      locked: true,
      createdByLock: true,
    };
    engine.documentStore.addGroup(inner);
    engine.documentStore.addGroup(outer);
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [outer.id],
    };
    engine.setSelection(unit);
    const command = createUnlockSelectionCommand(engine.documentStore, unit);
    expect(command).not.toBeNull();
    engine.execute(command!);

    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups.some((g) => g.id === outer.id)).toBe(false);
    expect(groups.some((g) => g.id === inner.id)).toBe(true);
    expect(engine.getSelection()).toEqual({
      nodeIds: [asNodeId("n3")],
      connectorIds: [],
      groupIds: [inner.id],
    });
  });

  it("keeps a pre-existing group when unlocking (clears locked only)", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const group: SelectionGroupRecord = {
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    engine.documentStore.addGroup(group);
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [group.id],
    };
    engine.execute(createLockSelectionCommand(engine.documentStore, unit)!);
    expect(engine.documentStore.getGroup(group.id)?.createdByLock).toBe(false);

    const unlock = createUnlockSelectionCommand(engine.documentStore, unit);
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    const after = engine.documentStore.getGroup(group.id)!;
    expect(after.locked).toBeUndefined();
    expect(after.createdByLock).toBeUndefined();
    expect(after.memberRefs).toHaveLength(2);
    expect(engine.getSelection()).toEqual(unit);
  });

  it("ungroups when unlock follows group-then-lock", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const previous = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.execute(createLockSelectionCommand(engine.documentStore, previous)!);
    const groupId = engine.getSelection().groupIds[0]!;
    expect(engine.documentStore.getGroup(groupId)?.createdByLock).toBe(true);

    engine.execute(createUnlockSelectionCommand(engine.documentStore, engine.getSelection())!);
    expect(engine.documentStore.getDocument().groups ?? []).toEqual([]);
    expect(engine.getSelection()).toEqual(previous);
  });

  it("clears locked only for templateInstance stamps", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const stamp: SelectionGroupRecord = {
      id: asGroupId("g-stamp"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      locked: true,
      templateInstance: true,
    };
    engine.documentStore.addGroup(stamp);
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [stamp.id],
    };
    const command = createUnlockSelectionCommand(engine.documentStore, unit);
    expect(command).not.toBeNull();
    engine.execute(command!);

    const after = engine.documentStore.getGroup(stamp.id)!;
    expect(after.locked).toBeUndefined();
    expect(after.templateInstance).toBe(true);
    expect(engine.getSelection()).toEqual(unit);
  });

  it("returns null when selection is not a locked unit", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    expect(
      createUnlockSelectionCommand(engine.documentStore, {
        nodeIds: [asNodeId("n1")],
        connectorIds: [],
        groupIds: [],
      }),
    ).toBeNull();
  });

  it("persists locked and createdByLock through serializer round-trip", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    const locked: SelectionGroupRecord = {
      id: asGroupId("g1"),
      memberRefs: [{ kind: "node", id: asNodeId("n1") }],
      locked: true,
      createdByLock: true,
    };
    engine.documentStore.addGroup(locked);

    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const serializer = new DocumentSerializer(nodeRegistry, new DefaultConnectorRegistry());
    const json = serializer.serialize(engine.documentStore.getDocument());
    expect(json.groups?.[0]).toMatchObject({ locked: true, createdByLock: true });
    const loaded = serializer.deserialize(json);
    expect(loaded.groups?.[0]?.locked).toBe(true);
    expect(loaded.groups?.[0]?.createdByLock).toBe(true);
  });

  it("persists templateInstance through serializer round-trip (absent → falsey)", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const stamp: SelectionGroupRecord = {
      id: asGroupId("g-stamp"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      templateInstance: true,
    };
    engine.documentStore.addGroup(stamp);

    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const serializer = new DocumentSerializer(nodeRegistry, new DefaultConnectorRegistry());
    const json = serializer.serialize(engine.documentStore.getDocument());
    expect(json.groups?.[0]).toMatchObject({ templateInstance: true });
    const loaded = serializer.deserialize(json);
    expect(loaded.groups?.[0]?.templateInstance).toBe(true);

    const plain: SelectionGroupRecord = {
      id: asGroupId("g-plain"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    const plainJson = serializer.serialize({
      ...createEmptyDocument(),
      nodes: engine.documentStore.getDocument().nodes,
      groups: [plain],
    });
    expect(plainJson.groups?.[0]).not.toHaveProperty("templateInstance");
    expect(serializer.deserialize(plainJson).groups?.[0]?.templateInstance).toBeFalsy();
  });
});
