// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DiagramEngine,
  DocumentSerializer,
  createAddConnectorCommand,
  createSetNodeRotationCommand,
  createSetNodeScaleCommand,
  defaultEdgePorts,
  documentsDeepEqual,
  resolvePortWorld,
  type ConnectorId,
  type NodeId,
  type Point,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { DefaultConnectorPathInvalidator } from "./ConnectorPathInvalidator";
import { connectorRecord, squareNode } from "../testUtils";

function pointsClose(a: Point, b: Point, tolerance = 1e-9): void {
  expect(Math.abs(a.x - b.x)).toBeLessThan(tolerance);
  expect(Math.abs(a.y - b.y)).toBeLessThan(tolerance);
}

interface Setup {
  readonly engine: DiagramEngine;
  readonly invalidator: DefaultConnectorPathInvalidator;
  readonly nodeId: NodeId;
  readonly connectorId: ConnectorId;
  readonly waypoints: readonly Point[];
}

function setup(waypoints: readonly Point[] = [{ x: 200, y: 120 }]): Setup {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);

  const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
  const target = squareNode("n2", { x: 300, y: 0, width: 80, height: 80 });
  engine.documentStore.addNode(source);
  engine.documentStore.addNode(target);

  const connector = connectorRecord(
    { nodeId: source.id, portId: "east" },
    { nodeId: target.id, portId: "west" },
    "straight",
    waypoints,
  );
  engine.execute(createAddConnectorCommand(connector));

  const invalidator = new DefaultConnectorPathInvalidator(
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
  );

  return { engine, invalidator, nodeId: source.id, connectorId: connector.id, waypoints };
}

function currentNode(engine: DiagramEngine, nodeId: NodeId) {
  return engine.documentStore.getDocument().nodes.find((n) => n.id === nodeId)!;
}

describe("ConnectorPathInvalidator", () => {
  it("finds connectors attached to a node as source or target", () => {
    const { invalidator, engine, nodeId, connectorId } = setup();
    const attached = invalidator.findAttachedConnectors(
      engine.documentStore.getDocument(),
      nodeId,
    );
    expect(attached).toEqual([connectorId]);
  });

  it.each([45, 90])("recomputes source endpoint to the rotated port at %i°", (angle) => {
    const { engine, invalidator, nodeId, connectorId } = setup();
    engine.execute(createSetNodeRotationCommand(engine.documentStore, nodeId, angle));
    invalidator.invalidateForNode(engine, nodeId);

    const node = currentNode(engine, nodeId);
    const expected = resolvePortWorld(node, "east", defaultEdgePorts).position;
    const path = invalidator.getPath(connectorId)!;
    pointsClose(path.points[0]!, expected);
  });

  it("preserves the connector waypoints array while recomputing the path", () => {
    const { engine, invalidator, nodeId, connectorId, waypoints } = setup();
    engine.execute(createSetNodeRotationCommand(engine.documentStore, nodeId, 45));
    invalidator.invalidateForNode(engine, nodeId);

    const connector = engine.documentStore
      .getDocument()
      .connectors.find((c) => c.id === connectorId)!;
    expect(connector.waypoints).toEqual(waypoints);
    // The recomputed polyline still threads the untouched waypoint.
    const path = invalidator.getPath(connectorId)!;
    expect(path.points).toContainEqual(waypoints[0]);
  });

  it("recomputes endpoints when the node is scaled", () => {
    const { engine, invalidator, nodeId, connectorId } = setup([]);
    engine.execute(createSetNodeScaleCommand(engine.documentStore, nodeId, 2, 2, "both"));
    invalidator.invalidateForNode(engine, nodeId);

    const node = currentNode(engine, nodeId);
    const expected = resolvePortWorld(node, "east", defaultEdgePorts).position;
    pointsClose(invalidator.getPath(connectorId)!.points[0]!, expected);
  });

  it("restores path endpoints after undo and redo of a rotation", () => {
    const { engine, invalidator, nodeId, connectorId } = setup([]);
    const unrotated = resolvePortWorld(
      currentNode(engine, nodeId),
      "east",
      defaultEdgePorts,
    ).position;

    engine.execute(createSetNodeRotationCommand(engine.documentStore, nodeId, 90));
    engine.undo();
    invalidator.invalidateForNode(engine, nodeId);
    pointsClose(invalidator.getPath(connectorId)!.points[0]!, unrotated);

    engine.redo();
    invalidator.invalidateForNode(engine, nodeId);
    const rotated = resolvePortWorld(currentNode(engine, nodeId), "east", defaultEdgePorts).position;
    pointsClose(invalidator.getPath(connectorId)!.points[0]!, rotated);
  });

  it("JSON round-trips a rotated node with an attached connector", () => {
    const { engine, nodeId } = setup();
    engine.execute(createSetNodeRotationCommand(engine.documentStore, nodeId, 30));

    const serializer = new DocumentSerializer(
      engine.pluginHost.nodeRegistry,
      engine.pluginHost.connectorRegistry,
    );
    const doc = engine.documentStore.getDocument();
    const roundTripped = serializer.deserialize(serializer.serialize(doc));
    expect(documentsDeepEqual(doc, roundTripped)).toBe(true);
  });
});

describe("Property 7 / 7a: rotation port follow and waypoint preservation", () => {
  it("start/end samples track world port positions across rotations; waypoints unchanged", () => {
    const waypoints = [{ x: 180, y: 90 }];
    for (const angle of [0, 30, 90, 170, 300]) {
      const { engine, invalidator, nodeId, connectorId } = setup(waypoints);
      engine.execute(createSetNodeRotationCommand(engine.documentStore, nodeId, angle));
      invalidator.invalidateForNode(engine, nodeId);

      const node = currentNode(engine, nodeId);
      const expected = resolvePortWorld(node, "east", defaultEdgePorts).position;
      pointsClose(invalidator.getPath(connectorId)!.points[0]!, expected);

      const connector = engine.documentStore
        .getDocument()
        .connectors.find((c) => c.id === connectorId)!;
      expect(connector.waypoints).toEqual(waypoints);
    }
  });
});
