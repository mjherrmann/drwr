import { DiagramEngine } from "../engine";
import { PluginHost } from "../plugins";
import type { ConnectorTypeDefinition, RoutingContext } from "../plugins";
import { createAddConnectorCommand, createAddNodeCommand } from "../commands";
import { createTestRectNodeType } from "../render/testRect";
import { createEmptyDocument } from "../store";
import { asConnectorId, asNodeId } from "../types";

export const TEST_STRAIGHT_CONNECTOR_TYPE = "platform.testStraight";

export function createTestStraightConnectorType(): ConnectorTypeDefinition {
  return {
    typeId: TEST_STRAIGHT_CONNECTOR_TYPE,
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

export function createExportTestEngine() {
  const pluginHost = new PluginHost();
  pluginHost.nodeRegistry.register(createTestRectNodeType());
  pluginHost.connectorRegistry.register(createTestStraightConnectorType());

  const engine = new DiagramEngine({
    pluginHost,
    document: createEmptyDocument({ name: "Export test" }),
  });

  const n1 = createTestRectNodeType().createDefault({
    id: asNodeId("n1"),
    bounds: { x: 0, y: 0, width: 100, height: 60 },
  });
  const n2 = createTestRectNodeType().createDefault({
    id: asNodeId("n2"),
    bounds: { x: 200, y: 40, width: 80, height: 50 },
  });
  const n3 = createTestRectNodeType().createDefault({
    id: asNodeId("n3"),
    bounds: { x: 400, y: 0, width: 40, height: 40 },
  });

  engine.execute(createAddNodeCommand(n1));
  engine.execute(createAddNodeCommand(n2));
  engine.execute(createAddNodeCommand(n3));

  const c12 = {
    id: asConnectorId("c12"),
    type: TEST_STRAIGHT_CONNECTOR_TYPE,
    source: { kind: "port" as const, nodeId: n1.id, portId: "E" },
    target: { kind: "port" as const, nodeId: n2.id, portId: "W" },
    routing: "straight" as const,
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray: "solid", opacity: 1 },
  };
  const c23 = {
    id: asConnectorId("c23"),
    type: TEST_STRAIGHT_CONNECTOR_TYPE,
    source: { kind: "port" as const, nodeId: n2.id, portId: "E" },
    target: { kind: "port" as const, nodeId: n3.id, portId: "W" },
    routing: "straight" as const,
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray: "solid", opacity: 1 },
  };

  engine.execute(createAddConnectorCommand(c12));
  engine.execute(createAddConnectorCommand(c23));

  return { engine, n1, n2, n3, c12, c23 };
}
