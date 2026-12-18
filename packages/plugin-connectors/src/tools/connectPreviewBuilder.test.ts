import { describe, expect, it } from "vitest";

import { asConnectorId, asNodeId, freeEndpoint } from "@drwr/core";

import { connectorRecord } from "../testUtils";
import { buildCreateConnectPreview, buildReconnectConnectPreview } from "./connectPreviewBuilder";

describe("connectPreviewBuilder", () => {
  it("uses straight routing while the create preview follows the pointer", () => {
    const preview = buildCreateConnectPreview({
      source: { kind: "port", nodeId: asNodeId("n1"), portId: "east" },
      sourcePosition: { x: 80, y: 40 },
      pointerWorld: { x: 40, y: 40 },
      nearestTarget: null,
      defaults: { routing: "bezier", arrowEnd: "triangle", arrowStart: "none" },
      strokeWidth: 1,
    });
    expect(preview.routing).toBe("straight");
    expect(preview.waypoints).toEqual([]);
    expect(preview.previewTargetPoint).toEqual({ x: 40, y: 40 });
  });

  it("uses session routing once a create preview claims a port", () => {
    const preview = buildCreateConnectPreview({
      source: { kind: "port", nodeId: asNodeId("n1"), portId: "east" },
      sourcePosition: { x: 80, y: 40 },
      pointerWorld: { x: 200, y: 40 },
      nearestTarget: {
        endpoint: { kind: "port", nodeId: asNodeId("n2"), portId: "west" },
        position: { x: 200, y: 40 },
      },
      defaults: { routing: "bezier", arrowEnd: "triangle", arrowStart: "none" },
      strokeWidth: 1,
    });
    expect(preview.routing).toBe("bezier");
  });

  it("uses straight routing while a reconnect preview follows the pointer", () => {
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "bezier",
      [{ x: 140, y: 10 }],
    );
    const preview = buildReconnectConnectPreview({
      connector,
      connectorId: asConnectorId("c1"),
      role: "target",
      draggedEndpoint: connector.target,
      draggedPosition: { x: 200, y: 40 },
      oppositeEndpoint: connector.source,
      oppositePosition: { x: 80, y: 40 },
      pointerWorld: { x: 120, y: 60 },
      nearestTarget: null,
    });
    expect(preview.routing).toBe("straight");
    expect(preview.waypoints).toEqual([]);
    expect(preview.previewTargetPoint).toEqual({ x: 120, y: 60 });
  });

  it("keeps connector routing and waypoints once a reconnect preview claims a port", () => {
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "bezier",
      [{ x: 140, y: 10 }],
    );
    const preview = buildReconnectConnectPreview({
      connector,
      connectorId: asConnectorId("c1"),
      role: "target",
      draggedEndpoint: connector.target,
      draggedPosition: { x: 200, y: 40 },
      oppositeEndpoint: connector.source,
      oppositePosition: { x: 80, y: 40 },
      pointerWorld: { x: 40, y: 0 },
      nearestTarget: {
        endpoint: { kind: "port", nodeId: asNodeId("n1"), portId: "north" },
        position: { x: 40, y: 0 },
      },
    });
    expect(preview.routing).toBe("bezier");
    expect(preview.waypoints).toEqual([{ x: 140, y: 10 }]);
  });

  it("still treats an unclaimed reconnect end as a free endpoint for detach preview", () => {
    const connector = connectorRecord(freeEndpoint({ x: 16, y: 16 }), freeEndpoint({ x: 160, y: 16 }));
    const preview = buildReconnectConnectPreview({
      connector,
      connectorId: asConnectorId("c1"),
      role: "source",
      draggedEndpoint: connector.source,
      draggedPosition: { x: 16, y: 16 },
      oppositeEndpoint: connector.target,
      oppositePosition: { x: 160, y: 16 },
      pointerWorld: { x: 48, y: 32 },
      nearestTarget: null,
    });
    expect(preview.connectorSource).toEqual(freeEndpoint({ x: 48, y: 32 }));
    expect(preview.routing).toBe("straight");
  });
});
