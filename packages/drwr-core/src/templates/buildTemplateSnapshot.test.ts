/**
 * buildTemplateSnapshot — remap, non-mutation, nested structure.
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine } from "../engine";
import { DefaultNodeRegistry } from "../plugins";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument, createNodeRecord } from "../store";
import { buildTemplateSnapshot } from "./buildTemplateSnapshot";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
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

describe("buildTemplateSnapshot", () => {
  it("returns null for empty selection", () => {
    const engine = makeEngine();
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      { nodeIds: [], connectorIds: [], groupIds: [] },
      { allocateLocalId: () => "local" },
    );
    expect(snap).toBeNull();
  });

  it("remaps ids and does not mutate the live document or groups", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    engine.documentStore.addGroup({
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    const before = structuredClone(engine.documentStore.getDocument());
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [],
        connectorIds: [],
        groupIds: [asGroupId("g1")],
      },
      { allocateLocalId: () => `s${++counter}` },
    );

    expect(snap).not.toBeNull();
    expect(snap!.nodes.map((entry) => entry.node.id)).toEqual([
      asNodeId("s1"),
      asNodeId("s2"),
    ]);
    expect(snap!.groups[0]!.id).toBe(asGroupId("s3"));
    expect(snap!.topLayerRefs).toEqual([{ kind: "group", id: asGroupId("s3") }]);
    expect(engine.documentStore.getDocument()).toEqual(before);
  });

  it("preserves nested group structure with remapped memberRefs", () => {
    const engine = makeEngine();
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
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [],
        connectorIds: [],
        groupIds: [asGroupId("g-outer")],
      },
      { allocateLocalId: () => `s${++counter}` },
    );

    expect(snap).not.toBeNull();
    expect(snap!.groups).toHaveLength(2);
    const outer = snap!.groups.find((g) =>
      g.memberRefs.some((ref) => ref.kind === "group"),
    )!;
    const innerId = outer.memberRefs.find((ref) => ref.kind === "group")!.id;
    const inner = snap!.groups.find((g) => g.id === innerId)!;
    expect(inner.memberRefs).toHaveLength(2);
    expect(outer.memberRefs).toHaveLength(2);
  });

  it("returns null for connectors-only selection when endpoints are unselected shapes", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const connector: ConnectorRecord = {
      id: asConnectorId("c1"),
      type: "line",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: asNodeId("n2") },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    };
    engine.documentStore.addConnector(connector);
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [],
        connectorIds: [asConnectorId("c1")],
        groupIds: [],
      },
      { allocateLocalId: () => `s${++counter}` },
    );
    expect(snap).toBeNull();
  });

  it("drops a connector whose endpoint shape is not selected", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const connector: ConnectorRecord = {
      id: asConnectorId("c1"),
      type: "line",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: asNodeId("n2") },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    };
    engine.documentStore.addConnector(connector);
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [asNodeId("n1")],
        connectorIds: [asConnectorId("c1")],
        groupIds: [],
      },
      { allocateLocalId: () => `s${++counter}` },
    );
    expect(snap).not.toBeNull();
    expect(snap!.nodes).toHaveLength(1);
    expect(snap!.nodes[0]!.node.id).toBe(asNodeId("s1"));
    expect(snap!.connectors).toHaveLength(0);
    expect(snap!.topLayerRefs).toEqual([{ kind: "node", id: asNodeId("s1") }]);
  });

  it("keeps a connector when both endpoint shapes are selected", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    const connector: ConnectorRecord = {
      id: asConnectorId("c1"),
      type: "line",
      source: { kind: "port" as const, nodeId: asNodeId("n1") },
      target: { kind: "port" as const, nodeId: asNodeId("n2") },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    };
    engine.documentStore.addConnector(connector);
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [asNodeId("n1"), asNodeId("n2")],
        connectorIds: [asConnectorId("c1")],
        groupIds: [],
      },
      { allocateLocalId: () => `s${++counter}` },
    );
    expect(snap).not.toBeNull();
    expect(snap!.nodes).toHaveLength(2);
    expect(snap!.connectors).toHaveLength(1);
    const src = snap!.connectors[0]!.source;
    expect(src.kind === "port" && src.nodeId).not.toBe(asNodeId("n1"));
  });

  it("keeps free-endpoint connectors without requiring shapes", () => {
    const engine = makeEngine();
    const connector: ConnectorRecord = {
      id: asConnectorId("c1"),
      type: "line",
      source: { kind: "free" as const, position: { x: 0, y: 0 } },
      target: { kind: "free" as const, position: { x: 40, y: 0 } },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    };
    engine.documentStore.addConnector(connector);
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [],
        connectorIds: [asConnectorId("c1")],
        groupIds: [],
      },
      { allocateLocalId: () => `s${++counter}` },
    );
    expect(snap).not.toBeNull();
    expect(snap!.nodes).toHaveLength(0);
    expect(snap!.connectors).toHaveLength(1);
    expect(snap!.topLayerRefs).toEqual([{ kind: "connector", id: asConnectorId("s1") }]);
  });

  it("peels templateInstance shells so re-save is a fresh member snapshot", () => {
    const engine = makeEngine();
    addNode(engine, "n1");
    addNode(engine, "n2", 40);
    addNode(engine, "n3", 80);
    engine.documentStore.addGroup({
      id: asGroupId("instance"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
        { kind: "node", id: asNodeId("n3") },
      ],
      templateInstance: true,
    });
    let counter = 0;
    const snap = buildTemplateSnapshot(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      {
        nodeIds: [],
        connectorIds: [],
        groupIds: [asGroupId("instance")],
      },
      { allocateLocalId: () => `s${++counter}` },
    );
    expect(snap).not.toBeNull();
    expect(snap!.nodes).toHaveLength(3);
    expect(snap!.groups).toHaveLength(0);
    expect(snap!.topLayerRefs).toEqual([
      { kind: "node", id: asNodeId("s1") },
      { kind: "node", id: asNodeId("s2") },
      { kind: "node", id: asNodeId("s3") },
    ]);
    expect(snap!.groups.every((group) => group.templateInstance !== true)).toBe(true);
  });
});

describe("buildTemplateSnapshot registry independence", () => {
  it("works with a standalone node registry", () => {
    const registry = new DefaultNodeRegistry();
    registry.register(createTestRectNodeType());
    const doc = {
      ...createEmptyDocument(),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: NODE_TYPE,
          bounds: { x: 0, y: 0, width: 10, height: 10 },
        }),
      ],
    };
    const snap = buildTemplateSnapshot(
      registry,
      doc,
      { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      { allocateLocalId: () => "local-n1" },
    );
    expect(snap?.nodes[0]?.node.id).toBe(asNodeId("local-n1"));
  });
});
