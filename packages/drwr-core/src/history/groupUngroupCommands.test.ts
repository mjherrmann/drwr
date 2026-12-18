/**
 * GroupSelectionCommand / UngroupSelectionCommand apply, revert, and selection.
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine } from "../engine";
import {
  createGroupSelectionCommand,
  createUngroupSelectionCommand,
} from "./index";
import { createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
} from "../types";

const CONNECTOR_STYLE = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid" as const,
  opacity: 1,
};

function addNode(engine: DiagramEngine, id: string, x = 0): void {
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId(id),
      type: "basic.square",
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

describe("GroupSelectionCommand", () => {
  it("creates a persistent ≥2-member group and unit selection", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const previous = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(previous);
    engine.execute(createGroupSelectionCommand(engine.documentStore, previous));

    const groups = engine.documentStore.getDocument().groups ?? [];
    expect(groups).toHaveLength(1);
    expect(groups[0]!.memberRefs).toHaveLength(2);
    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [groups[0]!.id],
    });
  });

  it("is a no-op when fewer than 2 top-layer targets", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    const selection = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(selection);
    engine.execute(createGroupSelectionCommand(engine.documentStore, selection));
    expect(engine.documentStore.getDocument().groups).toBeUndefined();
    expect(engine.getSelection()).toEqual(selection);
  });

  it("groups mixed node+connector selections", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    addConnector(engine, "c1", "n1", "n2");
    const previous = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [asConnectorId("c1")],
      groupIds: [] as const,
    };
    engine.execute(createGroupSelectionCommand(engine.documentStore, previous));
    const group = engine.documentStore.getDocument().groups![0]!;
    expect(group.memberRefs).toEqual([
      { kind: "node", id: asNodeId("n1") },
      { kind: "connector", id: asConnectorId("c1") },
    ]);
  });

  it("undo/redo restores membership and selection", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const previous = {
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(previous);
    engine.execute(createGroupSelectionCommand(engine.documentStore, previous));
    const groupId = engine.getSelection().groupIds[0]!;

    engine.undo();
    expect(engine.documentStore.getDocument().groups).toBeUndefined();
    expect(engine.getSelection()).toEqual(previous);

    engine.redo();
    expect(engine.documentStore.getGroup(groupId)).toBeDefined();
    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [groupId],
    });
  });
});

describe("UngroupSelectionCommand", () => {
  it("expands only the top layer and leaves nested groups intact", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    addNode(engine, "n3", 80);
    engine.documentStore.addGroup({
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    engine.documentStore.addGroup({
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: asGroupId("g-inner") },
        { kind: "node", id: asNodeId("n3") },
      ],
    });
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [asGroupId("g-outer")],
    };
    engine.setSelection(unit);
    engine.execute(createUngroupSelectionCommand(engine.documentStore, unit));

    expect(engine.documentStore.getGroup(asGroupId("g-outer"))).toBeUndefined();
    expect(engine.documentStore.getGroup(asGroupId("g-inner"))).toBeDefined();
    expect(engine.getSelection()).toEqual({
      nodeIds: [asNodeId("n3")],
      connectorIds: [],
      groupIds: [asGroupId("g-inner")],
    });
  });

  it("undo restores the group and unit selection", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    engine.documentStore.addGroup({
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [asGroupId("g1")],
    };
    engine.setSelection(unit);
    engine.execute(createUngroupSelectionCommand(engine.documentStore, unit));
    engine.undo();
    expect(engine.documentStore.getGroup(asGroupId("g1"))).toBeDefined();
    expect(engine.getSelection()).toEqual(unit);
  });

  it("is a no-op for templateInstance groups", () => {
    const engine = new DiagramEngine({ document: createEmptyDocument() });
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    engine.documentStore.addGroup({
      id: asGroupId("g-stamp"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
      templateInstance: true,
    });
    const unit = {
      nodeIds: [] as const,
      connectorIds: [] as const,
      groupIds: [asGroupId("g-stamp")],
    };
    engine.setSelection(unit);
    const before = structuredClone(engine.documentStore.getDocument());
    engine.execute(createUngroupSelectionCommand(engine.documentStore, unit));
    expect(engine.documentStore.getDocument()).toEqual(before);
    expect(engine.getSelection()).toEqual(unit);
  });
});
