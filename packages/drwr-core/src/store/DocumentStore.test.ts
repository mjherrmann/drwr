import { describe, expect, it, vi } from "vitest";

import { DocumentStore } from "./DocumentStore";
import { createEmptyDocument, createNodeRecord } from "./factories";
import { DiagramEventBus } from "../events";
import { MAX_NODE_SCALE, MIN_NODE_SCALE } from "../config";
import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type ConnectorRecord,
  type ConnectorStyle,
  type NodeRecord,
} from "../types";

const CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

function node(id = "n1", overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: "t",
    bounds: { x: 0, y: 0, width: 20, height: 20 },
    ...overrides,
  });
}

function connector(id = "c1", source = "n1", target = "n2"): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "line",
    source: { kind: "port" as const, nodeId: asNodeId(source) },
    target: { kind: "port" as const, nodeId: asNodeId(target) },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: CONNECTOR_STYLE,
  };
}

function newStore(bus?: DiagramEventBus): DocumentStore {
  return new DocumentStore(createEmptyDocument(), bus ? { eventBus: bus } : {});
}

describe("DocumentStore node CRUD", () => {
  it("adds and reads a node", () => {
    const store = newStore();
    store.addNode(node());
    expect(store.getDocument().nodes).toHaveLength(1);
  });

  it("rejects duplicate node ids", () => {
    const store = newStore();
    store.addNode(node());
    expect(() => store.addNode(node())).toThrow(/already exists/);
  });

  it("removes a node", () => {
    const store = newStore();
    store.addNode(node());
    store.removeNode(asNodeId("n1"));
    expect(store.getDocument().nodes).toHaveLength(0);
  });

  it("throws removing a missing node", () => {
    const store = newStore();
    expect(() => store.removeNode(asNodeId("nope"))).toThrow(/no node/);
  });

  it("normalizes rotation to [0,360) on add and update", () => {
    const store = newStore();
    store.addNode(node("n1", { rotation: 450 }));
    expect(store.getDocument().nodes[0]!.rotation).toBe(90);
    store.updateNode(asNodeId("n1"), { rotation: -90 });
    expect(store.getDocument().nodes[0]!.rotation).toBe(270);
  });

  it("clamps scale to [MIN,MAX] and never mutates bounds", () => {
    const store = newStore();
    store.addNode(node("n1", { scaleX: 1000, scaleY: 0.0001 }));
    const n = store.getDocument().nodes[0]!;
    expect(n.scaleX).toBe(MAX_NODE_SCALE);
    expect(n.scaleY).toBe(MIN_NODE_SCALE);
    expect(n.bounds).toEqual({ x: 0, y: 0, width: 20, height: 20 });
  });

  it("generates unique node and connector ids", () => {
    const store = newStore();
    const a = store.createNodeId();
    const b = store.createNodeId();
    expect(a).not.toBe(b);
    expect(store.createConnectorId()).not.toBe(store.createConnectorId());
  });
});

describe("DocumentStore connector CRUD", () => {
  it("adds, updates routing, and removes a connector", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.addNode(node("n2", { bounds: { x: 50, y: 0, width: 20, height: 20 } }));
    store.addConnector(connector());
    expect(store.getDocument().connectors).toHaveLength(1);
    store.updateConnector(asConnectorId("c1"), { routing: "orthogonal" });
    expect(store.getDocument().connectors[0]!.routing).toBe("orthogonal");
    store.removeConnector(asConnectorId("c1"));
    expect(store.getDocument().connectors).toHaveLength(0);
  });
});

describe("DocumentStore event emission", () => {
  it("emits node lifecycle and change events", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const added = vi.fn();
    const moved = vi.fn();
    const rotated = vi.fn();
    const scaled = vi.fn();
    bus.on("node:added", added);
    bus.on("node:moved", moved);
    bus.on("node:rotated", rotated);
    bus.on("node:scaled", scaled);

    store.addNode(node());
    store.updateNode(asNodeId("n1"), { bounds: { x: 5, y: 5, width: 20, height: 20 } });
    store.updateNode(asNodeId("n1"), { rotation: 30 });
    store.updateNode(asNodeId("n1"), { scaleX: 2, scaleY: 2 });

    expect(added).toHaveBeenCalledTimes(1);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(rotated).toHaveBeenCalledTimes(1);
    expect(scaled).toHaveBeenCalledTimes(1);
  });

  it("updateNodes rewrites the nodes array once and emits per-node events", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    store.addNode(node("n1"));
    store.addNode(node("n2", { bounds: { x: 40, y: 0, width: 20, height: 20 } }));
    store.addNode(node("n3", { bounds: { x: 80, y: 0, width: 20, height: 20 } }));

    const moved = vi.fn();
    bus.on("node:moved", moved);
    const nodesBefore = store.getDocument().nodes;

    store.updateNodes([
      { id: asNodeId("n1"), patch: { bounds: { x: 1, y: 2, width: 20, height: 20 } } },
      { id: asNodeId("n2"), patch: { bounds: { x: 41, y: 3, width: 20, height: 20 } } },
      { id: asNodeId("n3"), patch: { bounds: { x: 81, y: 4, width: 20, height: 20 } } },
    ]);

    const nodesAfter = store.getDocument().nodes;
    expect(nodesAfter).not.toBe(nodesBefore);
    expect(nodesAfter.map((n) => n.bounds.x)).toEqual([1, 41, 81]);
    expect(moved).toHaveBeenCalledTimes(3);
  });

  it("updateNodes merges duplicate ids (last patch wins) and throws on missing ids", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    store.addNode(node("n1", { rotation: 0 }));
    store.updateNodes([
      { id: asNodeId("n1"), patch: { rotation: 10 } },
      { id: asNodeId("n1"), patch: { rotation: 45 } },
    ]);
    expect(store.getDocument().nodes[0]!.rotation).toBe(45);
    expect(() =>
      store.updateNodes([{ id: asNodeId("missing"), patch: { rotation: 1 } }]),
    ).toThrow(/no node/);
  });

  it("does not emit change events when nothing changed", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const rotated = vi.fn();
    bus.on("node:rotated", rotated);
    store.addNode(node("n1", { rotation: 30 }));
    store.updateNode(asNodeId("n1"), { rotation: 30 });
    expect(rotated).not.toHaveBeenCalled();
  });

  it("emits connector:routingChanged only on a real change", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const routing = vi.fn();
    bus.on("connector:routingChanged", routing);
    store.addConnector(connector());
    store.updateConnector(asConnectorId("c1"), { routing: "straight" });
    expect(routing).not.toHaveBeenCalled();
    store.updateConnector(asConnectorId("c1"), { routing: "bezier" });
    expect(routing).toHaveBeenCalledTimes(1);
  });

  it("emits node:styled when only the label changes", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const styled = vi.fn();
    bus.on("node:styled", styled);
    store.addNode(node("n1", { label: { text: "before" } }));
    store.updateNode(asNodeId("n1"), { label: { text: "after" } });
    expect(styled).toHaveBeenCalledTimes(1);
    expect(styled).toHaveBeenCalledWith({ nodeId: asNodeId("n1") });
  });
});

describe("Property 10: Label-only node styled event", () => {
  it("emits node:styled when only alignment fields change", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const styled = vi.fn();
    bus.on("node:styled", styled);
    store.addNode(
      node("n1", {
        label: { text: "label", align: "left", verticalAlign: "top" },
      }),
    );
    store.updateNode(asNodeId("n1"), {
      label: { text: "label", align: "right", verticalAlign: "bottom" },
    });
    expect(styled).toHaveBeenCalledTimes(1);
  });
});

describe("DocumentStore grid settings", () => {
  it("emits exactly one grid:changed with the full payload on updateGrid", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const changed = vi.fn();
    bus.on("grid:changed", changed);

    store.updateGrid({ gridUnitPx: 24, snapEnabled: false });

    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith({ gridUnitPx: 24, snapEnabled: false });
    expect(store.getDocument().grid).toEqual({ gridUnitPx: 24, snapEnabled: false });
  });
});

describe("createEmptyDocument grid defaults", () => {
  it("initializes grid.snapEnabled to true", () => {
    expect(createEmptyDocument().grid.snapEnabled).toBe(true);
  });
});

describe("DocumentStore document name", () => {
  it("updates the name and emits document:renamed without changing nodes or connectors", () => {
    const bus = new DiagramEventBus();
    const store = newStore(bus);
    const renamed = vi.fn();
    bus.on("document:renamed", renamed);

    store.addNode(node("n1"));
    store.addConnector(connector());
    const beforeNodes = store.getDocument().nodes;
    const beforeConnectors = store.getDocument().connectors;
    const documentId = store.getDocument().id;

    store.updateDocumentName("Renamed");

    expect(store.getDocument().name).toBe("Renamed");
    expect(store.getDocument().nodes).toEqual(beforeNodes);
    expect(store.getDocument().connectors).toEqual(beforeConnectors);
    expect(renamed).toHaveBeenCalledTimes(1);
    expect(renamed).toHaveBeenCalledWith({ documentId, name: "Renamed" });
  });

  it("updates document meta without changing nodes or name", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.updateDocumentMeta({
      description: "Notes",
      tags: ["a", "b"],
    });
    expect(store.getDocument().meta).toEqual({
      description: "Notes",
      tags: ["a", "b"],
    });
    expect(store.getDocument().nodes).toHaveLength(1);

    store.updateDocumentMeta(undefined);
    expect(store.getDocument().meta).toBeUndefined();
  });
});

describe("DocumentStore group CRUD", () => {
  it("adds, gets, updates, and removes a group", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.addNode(node("n2", { bounds: { x: 40, y: 0, width: 20, height: 20 } }));
    const groupId = asGroupId("g1");
    store.addGroup({
      id: groupId,
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    expect(store.getGroup(groupId)?.memberRefs).toHaveLength(2);
    store.updateGroup(groupId, { locked: true });
    expect(store.getGroup(groupId)?.locked).toBe(true);
    store.removeGroup(groupId);
    expect(store.getGroup(groupId)).toBeUndefined();
    expect(store.getDocument().groups).toBeUndefined();
  });

  it("rejects duplicate group ids", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.addNode(node("n2"));
    const group = {
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node" as const, id: asNodeId("n1") },
        { kind: "node" as const, id: asNodeId("n2") },
      ],
    };
    store.addGroup(group);
    expect(() => store.addGroup(group)).toThrow(/already exists/);
  });

  it("prunes empty groups when all members are deleted", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.addNode(node("n2"));
    store.addGroup({
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    store.removeNode(asNodeId("n1"));
    expect(store.getGroup(asGroupId("g1"))?.memberRefs).toEqual([
      { kind: "node", id: asNodeId("n2") },
    ]);
    store.removeNode(asNodeId("n2"));
    expect(store.getGroup(asGroupId("g1"))).toBeUndefined();
  });

  it("does not remove an intact nested group when only outer leaf members are deleted", () => {
    const store = newStore();
    store.addNode(node("n1"));
    store.addNode(node("n2"));
    store.addNode(node("n3", { bounds: { x: 80, y: 0, width: 20, height: 20 } }));
    store.addGroup({
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });
    store.addGroup({
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: asGroupId("g-inner") },
        { kind: "node", id: asNodeId("n3") },
      ],
    });
    store.removeNode(asNodeId("n3"));
    expect(store.getGroup(asGroupId("g-inner"))?.memberRefs).toHaveLength(2);
    expect(store.getGroup(asGroupId("g-outer"))?.memberRefs).toEqual([
      { kind: "group", id: asGroupId("g-inner") },
    ]);
  });

  it("generates unique group ids", () => {
    const store = newStore();
    expect(store.createGroupId()).not.toBe(store.createGroupId());
  });
});
