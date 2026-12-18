/**
 * Batch command unit tests — multi-target apply/undo, no-op, Property 5.
 */

import { describe, expect, it } from "vitest";

import {
  createBatchSetNodeLabelTextCommand,
  createBatchUpdateConnectorArrowsCommand,
  createBatchUpdateConnectorEndpointsCommand,
  createBatchUpdateConnectorRoutingCommand,
  createBatchUpdateConnectorStyleCommand,
  createBatchUpdateNodeStyleCommand,
} from "./index";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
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

function node(id: string, overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: "t",
    bounds: { x: 0, y: 0, width: 20, height: 20 },
    ...overrides,
  });
}

function connector(id: string, source = "n1", target = "n2"): ConnectorRecord {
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

function store(): DocumentStore {
  return new DocumentStore(createEmptyDocument());
}

describe("batch style commands", () => {
  it("applies and undoes node style patches for listed ids only", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addNode(node("n3"));

    const cmd = createBatchUpdateNodeStyleCommand(s, [
      { nodeId: asNodeId("n1"), patch: { fill: "#f00" } },
      { nodeId: asNodeId("n2"), patch: { fill: "#0f0" } },
    ]);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);

    const doc = s.getDocument();
    expect(doc.nodes.find((n) => n.id === asNodeId("n1"))!.style.fill).toBe("#f00");
    expect(doc.nodes.find((n) => n.id === asNodeId("n2"))!.style.fill).toBe("#0f0");
    expect(doc.nodes.find((n) => n.id === asNodeId("n3"))!.style.fill).toBe(
      node("n3").style.fill,
    );

    cmd.revert(s);
    expect(s.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!.style.fill).toBe(
      node("n1").style.fill,
    );
  });

  it("is no-op when entries empty or patches unchanged", () => {
    const s = store();
    s.addNode(node("n1"));
    expect(createBatchUpdateNodeStyleCommand(s, []).isNoOp()).toBe(true);
    const same = createBatchUpdateNodeStyleCommand(s, [
      { nodeId: asNodeId("n1"), patch: { fill: node("n1").style.fill } },
    ]);
    expect(same.isNoOp()).toBe(true);
  });

  it("Property 5: omitted connector ids stay unchanged on connector style batch", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addConnector(connector("c1"));
    s.addConnector(connector("c2", "n1", "n2"));

    const cmd = createBatchUpdateConnectorStyleCommand(s, [
      { connectorId: asConnectorId("c1"), patch: { stroke: "#abc" } },
    ]);
    cmd.apply(s);

    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.style.stroke).toBe(
      "#abc",
    );
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c2"))!.style.stroke).toBe(
      "#000",
    );

    cmd.revert(s);
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.style.stroke).toBe(
      "#000",
    );
  });
});

describe("batch label and connector mutation commands", () => {
  it("batch label text applies to listed nodes only", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    const cmd = createBatchSetNodeLabelTextCommand(s, [asNodeId("n1")], "hello");
    cmd.apply(s);
    expect(s.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!.label.text).toBe("hello");
    expect(s.getDocument().nodes.find((n) => n.id === asNodeId("n2"))!.label.text).toBe("");
    cmd.revert(s);
    expect(s.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!.label.text).toBe("");
  });

  it("batch routing and arrows only touch listed connectors", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addConnector(connector("c1"));
    s.addConnector(connector("c2"));

    const routing = createBatchUpdateConnectorRoutingCommand(s, [
      {
        connectorId: asConnectorId("c1"),
        newRouting: "orthogonal",
        newWaypoints: [],
      },
    ]);
    routing.apply(s);
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.routing).toBe(
      "orthogonal",
    );
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c2"))!.routing).toBe(
      "straight",
    );
    routing.revert(s);

    const arrows = createBatchUpdateConnectorArrowsCommand(s, [
      {
        connectorId: asConnectorId("c1"),
        newArrowStart: undefined,
        newArrowEnd: "triangle",
      },
    ]);
    arrows.apply(s);
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.arrowEnd).toBe(
      "triangle",
    );
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c2"))!.arrowEnd).toBe(
      undefined,
    );
    arrows.revert(s);
  });
});

describe("batch update connector endpoints", () => {
  it("applies and reverts endpoint patches", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addConnector({
      ...connector("c1"),
      source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.2" },
      target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.5" },
    });

    const cmd = createBatchUpdateConnectorEndpointsCommand(s, [
      {
        connectorId: asConnectorId("c1"),
        role: "source",
        newEndpoint: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.5" },
      },
    ]);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);

    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.source).toEqual({
      kind: "port" as const, nodeId: asNodeId("n1"),
      portId: "p:n:0.5",
    });
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.target).toEqual({
      kind: "port" as const, nodeId: asNodeId("n2"),
      portId: "p:s:0.5",
    });

    cmd.revert(s);
    expect(s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!.source).toEqual({
      kind: "port" as const, nodeId: asNodeId("n1"),
      portId: "p:n:0.2",
    });
  });

  it("is no-op when entries empty or endpoints unchanged", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addConnector({
      ...connector("c1"),
      source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.2" },
      target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.5" },
    });

    expect(createBatchUpdateConnectorEndpointsCommand(s, []).isNoOp()).toBe(true);

    const same = createBatchUpdateConnectorEndpointsCommand(s, [
      {
        connectorId: asConnectorId("c1"),
        role: "source",
        newEndpoint: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.2" },
      },
    ]);
    expect(same.isNoOp()).toBe(true);
  });

  it("applies dual-end patches on one connector in a single command", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2"));
    s.addConnector({
      ...connector("c1"),
      source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.1" },
      target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.9" },
    });

    const cmd = createBatchUpdateConnectorEndpointsCommand(s, [
      {
        connectorId: asConnectorId("c1"),
        role: "source",
        newEndpoint: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.25" },
      },
      {
        connectorId: asConnectorId("c1"),
        role: "target",
        newEndpoint: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.75" },
      },
    ]);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);

    const live = s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!;
    expect(live.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.25" });
    expect(live.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.75" });

    cmd.revert(s);
    const restored = s.getDocument().connectors.find((c) => c.id === asConnectorId("c1"))!;
    expect(restored.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.1" });
    expect(restored.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.9" });
  });
});
