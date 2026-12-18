import { describe, expect, it } from "vitest";

import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../../plugins";
import type { ConnectorTypeDefinition, RoutingContext } from "../../plugins";
import { createNodeRecord } from "../../store";
import { asConnectorId, asDocumentId, asNodeId, type DiagramDocument } from "../../types";
import { DefaultHitTester } from "./HitTester";
import { nodeHitTest } from "./nodeHitTest";
import { createTestRectNodeType } from "../../render/testRect";

function createTestStraightConnectorType(): ConnectorTypeDefinition {
  return {
    typeId: "platform.testStraight",
    computePath(routing: RoutingContext) {
      const { sourcePoint, targetPoint } = routing;
      return {
        svgPath: `M${sourcePoint.x},${sourcePoint.y} L${targetPoint.x},${targetPoint.y}`,
        points: [sourcePoint, targetPoint],
      };
    },
    renderers: {
      svg: { drawPath(): void {} },
      canvas2d: { drawPath(): void {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

function tester(): DefaultHitTester {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  return new DefaultHitTester(nodeRegistry, new DefaultConnectorRegistry());
}

function testerWithConnectors(): DefaultHitTester {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  connectorRegistry.register(createTestStraightConnectorType());
  return new DefaultHitTester(nodeRegistry, connectorRegistry);
}

describe("nodeHitTest", () => {
  it("hits inside a rotated rectangle OBB", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "platform.testRect",
      bounds: { x: 0, y: 0, width: 100, height: 40 },
      rotation: 45,
    });
    const center = { x: 50, y: 20 };
    expect(nodeHitTest(node, center, nodeRegistry)).toBe(true);
  });

  it("misses outside the rotated OBB even when inside axis-aligned bounds", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "platform.testRect",
      bounds: { x: 0, y: 0, width: 100, height: 40 },
      rotation: 45,
    });
    expect(nodeHitTest(node, { x: 0, y: 0 }, nodeRegistry)).toBe(false);
  });

  it("hits unrotated axis-aligned bounds", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "platform.testRect",
      bounds: { x: 10, y: 10, width: 50, height: 30 },
    });
    expect(nodeHitTest(node, { x: 20, y: 20 }, nodeRegistry)).toBe(true);
    expect(nodeHitTest(node, { x: 0, y: 0 }, nodeRegistry)).toBe(false);
  });
});

describe("DefaultHitTester", () => {
  it("returns the node with the highest zIndex on overlap", () => {
    const hitTester = tester();
    const doc = {
      id: asDocumentId("d"),
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      connectors: [],
      nodes: [
        createNodeRecord({
          id: asNodeId("low"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: asNodeId("high"),
          type: "platform.testRect",
          bounds: { x: 10, y: 10, width: 80, height: 80 },
          zIndex: 5,
        }),
      ],
    };
    const hit = hitTester.hitTest({ x: 50, y: 50 }, doc);
    expect(hit).toEqual({ kind: "node", nodeId: asNodeId("high") });
  });

  it("breaks zIndex ties by later insertion order", () => {
    const hitTester = tester();
    const doc = {
      id: asDocumentId("d"),
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      connectors: [],
      nodes: [
        createNodeRecord({
          id: asNodeId("first"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          zIndex: 2,
        }),
        createNodeRecord({
          id: asNodeId("second"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          zIndex: 2,
        }),
      ],
    };
    const hit = hitTester.hitTest({ x: 50, y: 50 }, doc);
    expect(hit).toEqual({ kind: "node", nodeId: asNodeId("second") });
  });

  it("prefers a node over a connector at the same zIndex", () => {
    const hitTester = testerWithConnectors();
    const doc = {
      id: asDocumentId("d"),
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "platform.testRect",
          bounds: { x: 200, y: 0, width: 100, height: 100 },
        }),
        createNodeRecord({
          id: asNodeId("over"),
          type: "platform.testRect",
          bounds: { x: 120, y: 20, width: 60, height: 60 },
          zIndex: 0,
        }),
      ],
      connectors: [
        {
          id: asConnectorId("c1"),
          type: "platform.testStraight",
          source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
          target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid" as const, opacity: 1 },
        },
      ],
    };
    // Path runs near y=50 through the overlapping node.
    const hit = hitTester.hitTest({ x: 150, y: 50 }, doc);
    expect(hit).toEqual({ kind: "node", nodeId: asNodeId("over") });
  });

  it("prefers a higher-z connector over a lower-z node at the same point", () => {
    const hitTester = testerWithConnectors();
    const doc = {
      id: asDocumentId("d"),
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "platform.testRect",
          bounds: { x: 200, y: 0, width: 100, height: 100 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: asNodeId("over"),
          type: "platform.testRect",
          bounds: { x: 120, y: 20, width: 60, height: 60 },
          zIndex: 1,
        }),
      ],
      connectors: [
        {
          id: asConnectorId("c1"),
          type: "platform.testStraight",
          source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
          target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 5,
          style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid" as const, opacity: 1 },
        },
      ],
    };
    const hit = hitTester.hitTest({ x: 150, y: 50 }, doc);
    expect(hit).toEqual({ kind: "connector", connectorId: asConnectorId("c1") });
  });

  describe("hitTestRect", () => {
    it("includes a node whose AABB partially overlaps the marquee", () => {
      const hitTester = tester();
      const doc = {
        id: asDocumentId("d"),
        name: "t",
        version: 1,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        grid: { gridUnitPx: 16, snapEnabled: true },
        connectors: [],
        nodes: [
          createNodeRecord({
            id: asNodeId("inside"),
            type: "platform.testRect",
            bounds: { x: 40, y: 40, width: 80, height: 80 },
          }),
          createNodeRecord({
            id: asNodeId("outside"),
            type: "platform.testRect",
            bounds: { x: 300, y: 300, width: 40, height: 40 },
          }),
        ],
      };
      const result = hitTester.hitTestRect({ x: 90, y: 90, width: 40, height: 40 }, doc);
      expect(result.nodeIds).toEqual([asNodeId("inside")]);
      expect(result.connectorIds).toEqual([]);
    });

    it("includes a connector whose routed path crosses the marquee", () => {
      const hitTester = testerWithConnectors();
      const doc: DiagramDocument = {
        id: asDocumentId("d"),
        name: "t",
        version: 1,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        grid: { gridUnitPx: 16, snapEnabled: true },
        nodes: [
          createNodeRecord({
            id: asNodeId("n1"),
            type: "platform.testRect",
            bounds: { x: 0, y: 0, width: 100, height: 100 },
          }),
          createNodeRecord({
            id: asNodeId("n2"),
            type: "platform.testRect",
            bounds: { x: 200, y: 0, width: 100, height: 100 },
          }),
        ],
        connectors: [
          {
            id: asConnectorId("c1"),
            type: "platform.testStraight",
            source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
            target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
            routing: "straight",
            waypoints: [],
            zIndex: 0,
            style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
          },
        ],
      };
      const result = hitTester.hitTestRect({ x: 120, y: 40, width: 20, height: 20 }, doc);
      expect(result.nodeIds).toEqual([]);
      expect(result.connectorIds).toEqual([asConnectorId("c1")]);
    });

    it("returns empty for zero-area marquee rectangles", () => {
      const hitTester = tester();
      const doc = {
        id: asDocumentId("d"),
        name: "t",
        version: 1,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        grid: { gridUnitPx: 16, snapEnabled: true },
        connectors: [],
        nodes: [
          createNodeRecord({
            id: asNodeId("n1"),
            type: "platform.testRect",
            bounds: { x: 0, y: 0, width: 100, height: 100 },
          }),
        ],
      };
      const result = hitTester.hitTestRect({ x: 10, y: 10, width: 0, height: 0 }, doc);
      expect(result).toEqual({ nodeIds: [], connectorIds: [] });
    });
  });

  it("scales connector path hit tolerance inversely with zoom", () => {
    const hitTester = testerWithConnectors();
    const baseDoc = {
      id: asDocumentId("d"),
      name: "t",
      version: 1,
      grid: { gridUnitPx: 16, snapEnabled: true },
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "platform.testRect",
          bounds: { x: 0, y: 0, width: 100, height: 100 },
        }),
        createNodeRecord({
          id: asNodeId("n2"),
          type: "platform.testRect",
          bounds: { x: 200, y: 0, width: 100, height: 100 },
        }),
      ],
      connectors: [
        {
          id: asConnectorId("c1"),
          type: "platform.testStraight",
          source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
          target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid" as const, opacity: 1 },
        },
      ],
    };
    // Path runs near y=50; 9 world units off the line is outside 6px at zoom 1,
    // but inside 6px screen tolerance at zoom 0.5 (world radius 12).
    const nearPath = { x: 150, y: 59 };
    expect(
      hitTester.hitTest(nearPath, {
        ...baseDoc,
        viewport: { panX: 0, panY: 0, zoom: 1 },
      }),
    ).toBeNull();
    expect(
      hitTester.hitTest(nearPath, {
        ...baseDoc,
        viewport: { panX: 0, panY: 0, zoom: 0.5 },
      }),
    ).toEqual({ kind: "connector", connectorId: asConnectorId("c1") });
  });
});
