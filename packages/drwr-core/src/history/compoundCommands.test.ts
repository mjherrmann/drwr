import { describe, expect, it } from "vitest";

import { DocumentStore, createNodeRecord, createEmptyDocument } from "../store";
import { DefaultNodeRegistry } from "../plugins";
import { asConnectorId, asGroupId, asNodeId } from "../types";
import {
  MoveNodesCommand,
  ResizeNodesCommand,
  RotateNodesCommand,
  DeleteSelectionCommand,
  buildDeleteSelectionSnapshot,
  createDeleteSelectionCommand,
} from "./index";

const SQUARE = "basic.square";
const emptyRegistry = new DefaultNodeRegistry();

const CONNECTOR_STYLE = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid" as const,
  opacity: 1,
};

describe("MoveNodesCommand", () => {
  it("execute/undo round-trip restores all node positions", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 50, y: 10, width: 20, height: 20 },
      }),
    );

    const cmd = new MoveNodesCommand([
      {
        nodeId: asNodeId("a"),
        previousBounds: { x: 0, y: 0, width: 20, height: 20 },
        nextBounds: { x: 10, y: 5, width: 20, height: 20 },
      },
      {
        nodeId: asNodeId("b"),
        previousBounds: { x: 50, y: 10, width: 20, height: 20 },
        nextBounds: { x: 60, y: 15, width: 20, height: 20 },
      },
    ]);

    cmd.apply(store);
    expect(store.getDocument().nodes[0]!.bounds).toEqual({ x: 10, y: 5, width: 20, height: 20 });
    expect(store.getDocument().nodes[1]!.bounds).toEqual({ x: 60, y: 15, width: 20, height: 20 });

    cmd.revert(store);
    expect(store.getDocument().nodes[0]!.bounds).toEqual({ x: 0, y: 0, width: 20, height: 20 });
    expect(store.getDocument().nodes[1]!.bounds).toEqual({ x: 50, y: 10, width: 20, height: 20 });
  });
});

describe("ResizeNodesCommand", () => {
  it("execute/undo round-trip restores scale and bounds origin", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 60, y: 0, width: 40, height: 40 },
      }),
    );

    const cmd = new ResizeNodesCommand(
      [
        {
          nodeId: asNodeId("a"),
          previous: { scaleX: 1, scaleY: 1, boundsX: 0, boundsY: 0 },
          next: { scaleX: 1.5, scaleY: 1, boundsX: -5, boundsY: 0 },
        },
        {
          nodeId: asNodeId("b"),
          previous: { scaleX: 1, scaleY: 1, boundsX: 60, boundsY: 0 },
          next: { scaleX: 1.5, scaleY: 1, boundsX: 55, boundsY: 0 },
        },
      ],
      "x",
    );

    cmd.apply(store);
    expect(store.getDocument().nodes[0]!.scaleX).toBe(1.5);
    expect(store.getDocument().nodes[1]!.scaleX).toBe(1.5);

    cmd.revert(store);
    expect(store.getDocument().nodes[0]!.scaleX).toBe(1);
    expect(store.getDocument().nodes[1]!.bounds.x).toBe(60);
  });
});

describe("RotateNodesCommand", () => {
  it("execute/undo round-trip restores rotation and bounds origin", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 60, y: 20, width: 40, height: 40 },
        rotation: 15,
      }),
    );

    const cmd = new RotateNodesCommand([
      {
        nodeId: asNodeId("a"),
        previousRotation: 0,
        nextRotation: 30,
        previousBoundsX: 0,
        previousBoundsY: 0,
        nextBoundsX: 10,
        nextBoundsY: 5,
      },
      {
        nodeId: asNodeId("b"),
        previousRotation: 15,
        nextRotation: 45,
        previousBoundsX: 60,
        previousBoundsY: 20,
        nextBoundsX: 70,
        nextBoundsY: 25,
      },
    ]);

    cmd.apply(store);
    expect(store.getDocument().nodes[0]!.rotation).toBe(30);
    expect(store.getDocument().nodes[1]!.rotation).toBe(45);

    cmd.revert(store);
    expect(store.getDocument().nodes[0]!.rotation).toBe(0);
    expect(store.getDocument().nodes[1]!.bounds.x).toBe(60);
  });
});

describe("DeleteSelectionCommand", () => {
  it("removes multiple nodes and standalone connectors with one undo entry", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 50, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("c"),
        type: SQUARE,
        bounds: { x: 100, y: 0, width: 20, height: 20 },
      }),
    );
    const connectorId = asConnectorId("edge");
    store.addConnector({
      id: connectorId,
      type: "default",
      source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "east" },
      target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "west" },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    });

    const cmd = new DeleteSelectionCommand(
      buildDeleteSelectionSnapshot(store, {
        nodeIds: [asNodeId("a"), asNodeId("c")],
        connectorIds: [connectorId], groupIds: []
      }, emptyRegistry),
    );

    cmd.apply(store);
    expect(store.getDocument().nodes).toHaveLength(1);
    expect(store.getDocument().nodes[0]!.id).toBe(asNodeId("b"));
    expect(store.getDocument().connectors).toHaveLength(0);

    cmd.revert(store);
    expect(store.getDocument().nodes).toHaveLength(3);
    expect(store.getDocument().connectors).toHaveLength(1);
  });

  it("deletes a selected group unit (all members + group) in one undo step", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 50, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("keep"),
        type: SQUARE,
        bounds: { x: 100, y: 0, width: 20, height: 20 },
      }),
    );
    const groupId = asGroupId("g1");
    store.addGroup({
      id: groupId,
      memberRefs: [
        { kind: "node", id: asNodeId("a") },
        { kind: "node", id: asNodeId("b") },
      ],
    });

    const cmd = createDeleteSelectionCommand(store, {
      nodeIds: [],
      connectorIds: [],
      groupIds: [groupId],
    }, emptyRegistry);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(store);
    expect(store.getDocument().nodes.map((n) => n.id)).toEqual([asNodeId("keep")]);
    expect(store.getDocument().groups ?? []).toHaveLength(0);

    cmd.revert(store);
    expect(store.getDocument().nodes).toHaveLength(3);
    expect(store.getGroup(groupId)?.memberRefs).toEqual([
      { kind: "node", id: asNodeId("a") },
      { kind: "node", id: asNodeId("b") },
    ]);
  });

  it("deletes a template instance unit as one group", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 40, y: 0, width: 20, height: 20 },
      }),
    );
    const instanceId = asGroupId("tmpl");
    store.addGroup({
      id: instanceId,
      memberRefs: [
        { kind: "node", id: asNodeId("a") },
        { kind: "node", id: asNodeId("b") },
      ],
      templateInstance: true,
    });

    const cmd = createDeleteSelectionCommand(store, {
      nodeIds: [],
      connectorIds: [],
      groupIds: [instanceId],
    }, emptyRegistry);
    cmd.apply(store);
    expect(store.getDocument().nodes).toHaveLength(0);
    expect(store.getDocument().groups ?? []).toHaveLength(0);
    cmd.revert(store);
    expect(store.getGroup(instanceId)?.templateInstance).toBe(true);
    expect(store.getDocument().nodes).toHaveLength(2);
  });

  it("dedupes connectors already captured on selected nodes", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("a"),
        type: SQUARE,
        bounds: { x: 0, y: 0, width: 20, height: 20 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("b"),
        type: SQUARE,
        bounds: { x: 50, y: 0, width: 20, height: 20 },
      }),
    );
    const connectorId = asConnectorId("edge");
    store.addConnector({
      id: connectorId,
      type: "default",
      source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "east" },
      target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "west" },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: CONNECTOR_STYLE,
    });

    const cmd = new DeleteSelectionCommand(
      buildDeleteSelectionSnapshot(store, {
        nodeIds: [asNodeId("a"), asNodeId("b")],
        connectorIds: [connectorId], groupIds: []
      }, emptyRegistry),
    );

    cmd.apply(store);
    expect(store.getDocument().nodes).toHaveLength(0);
    expect(store.getDocument().connectors).toHaveLength(0);

    cmd.revert(store);
    expect(store.getDocument().nodes).toHaveLength(2);
    expect(store.getDocument().connectors).toHaveLength(1);
  });
});
