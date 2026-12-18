import { describe, expect, it } from "vitest";

import { buildRoutingContext, asNodeId, type ConnectorRecord } from "@drwr/core";

import { defaultConnectorType } from "../connectorType";
import { connectorRecord, makeDocument, makeNodeRegistry, squareNode } from "../testUtils";
import {
  distanceToKnotSpan,
  knotSpanIndexNearest,
  nearestConnectorPathInsertion,
  projectOntoKnotSpan,
} from "./pathInsertion";
import { projectPointOntoSegment, WAYPOINT_INSERT_TOLERANCE } from "./waypointGeometry";

function bezierRoutingContext(): {
  connector: ConnectorRecord;
  routingCtx: NonNullable<ReturnType<typeof buildRoutingContext>>;
  registry: ReturnType<typeof makeNodeRegistry>;
  doc: ReturnType<typeof makeDocument>;
} {
  const registry = makeNodeRegistry();
  const connector = connectorRecord(
    { nodeId: asNodeId("n1"), portId: "east" },
    { nodeId: asNodeId("n2"), portId: "west" },
    "bezier",
  );
  const doc = makeDocument(
    [
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }, { rotation: 90 }),
      squareNode("n2", { x: 300, y: 0, width: 80, height: 80 }),
    ],
    [connector],
  );
  const routingCtx = buildRoutingContext(doc, registry, connector);
  if (routingCtx === null) throw new Error("routing context expected");
  return { connector, routingCtx, registry, doc };
}

describe("pathInsertion", () => {
  it("detects hits on bezier geometry that miss the endpoint chord", () => {
    const { routingCtx } = bezierRoutingContext();
    const path = defaultConnectorType.computePath(routingCtx);
    const sample = path.points[Math.floor(path.points.length / 2)]!;
    const chord = projectPointOntoSegment(
      sample,
      routingCtx.sourcePoint,
      routingCtx.targetPoint,
    );
    expect(chord.distance).toBeGreaterThan(WAYPOINT_INSERT_TOLERANCE);
    expect(distanceToKnotSpan(routingCtx, 0, sample)).toBeLessThanOrEqual(
      WAYPOINT_INSERT_TOLERANCE,
    );
  });

  it("projects onto the bezier span, not the chord", () => {
    const { routingCtx } = bezierRoutingContext();
    const path = defaultConnectorType.computePath(routingCtx);
    const sample = path.points[Math.floor(path.points.length / 2)]!;
    const projected = projectOntoKnotSpan(routingCtx, knotSpanIndexNearest(routingCtx, sample), sample);
    expect(projected.x).toBeCloseTo(sample.x, 0);
    expect(projected.y).toBeCloseTo(sample.y, 0);
  });
});

describe("nearestConnectorPathInsertion tool helper", () => {
  it("returns an insertion on the rendered bezier path", () => {
    const { connector, routingCtx, registry, doc } = bezierRoutingContext();
    const path = defaultConnectorType.computePath(routingCtx);
    const sample = path.points[Math.floor(path.points.length / 2)]!;

    const ctx = {
      engine: {
        documentStore: { getDocument: () => doc },
        pluginHost: { nodeRegistry: registry },
      },
      screenToWorld: (p: { x: number; y: number }) => p,
      worldToScreen: (p: { x: number; y: number }) => p,
      hitTest: () => null,
      pointerScreenPoint: () => ({ x: 0, y: 0 }),
      viewportBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
    };

    const insertion = nearestConnectorPathInsertion(ctx as never, connector, sample);
    expect(insertion).not.toBeNull();
    expect(insertion!.index).toBe(0);
  });
});
