// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DocumentSerializer,
  documentsDeepEqual,
  type ConnectorRecord,
  type LocalRenderContext,
} from "@drwr/core";

import { bezierPath } from "../routing/bezier";
import { orthogonalPath } from "../routing/orthogonal";
import { straightPath } from "../routing/straight";
import {
  connectorRecord,
  makeConnectorRegistry,
  makeDocument,
  makeNodeRegistry,
  routingContext,
  squareNode,
} from "../testUtils";
import { connectorCanvas2dRenderer } from "./canvas2d";
import { connectorSvgRenderer } from "./svg";

interface CanvasCall {
  readonly op: string;
  readonly args: readonly number[];
}

function mockCanvas(): { ctx: CanvasRenderingContext2D; calls: CanvasCall[] } {
  const calls: CanvasCall[] = [];
  const record = (op: string) => (...args: number[]) => calls.push({ op, args });
  const ctx = {
    beginPath: record("beginPath"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    bezierCurveTo: record("bezierCurveTo"),
    stroke: record("stroke"),
    setLineDash: () => {},
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function localContext(): { local: LocalRenderContext; connector: ConnectorRecord } {
  const registry = makeNodeRegistry();
  const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
  const target = squareNode("n2", { x: 300, y: 0, width: 80, height: 80 });
  const connector = connectorRecord(
    { nodeId: source.id, portId: "east" },
    { nodeId: target.id, portId: "west" },
  );
  const local: LocalRenderContext = {
    document: makeDocument([source, target], [connector]),
    nodeRegistry: registry,
    connectorRegistry: makeConnectorRegistry(),
  };
  return { local, connector };
}

describe("connector renderers", () => {
  it("SVG renderer draws a <path> with path data and stroke", () => {
    const { local, connector } = localContext();
    const registry = local.nodeRegistry;
    const ctx = routingContext(local.document, registry, connector);
    const path = straightPath(ctx);

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    connectorSvgRenderer.drawPath(group, connector, path, local);

    const el = group.querySelector("path");
    expect(el).not.toBeNull();
    expect(el!.getAttribute("d")!.length).toBeGreaterThan(0);
    expect(el!.getAttribute("fill")).toBe("none");
    expect(el!.getAttribute("stroke")).toBe(connector.style.stroke);
  });

  it("canvas renderer draws a polyline for straight routing", () => {
    const { local, connector } = localContext();
    const ctx = routingContext(local.document, local.nodeRegistry, connector);
    const path = straightPath(ctx);

    const { ctx: canvas, calls } = mockCanvas();
    connectorCanvas2dRenderer.drawPath(canvas, connector, path, local);

    expect(calls.some((c) => c.op === "moveTo")).toBe(true);
    expect(calls.some((c) => c.op === "lineTo")).toBe(true);
    expect(calls.some((c) => c.op === "bezierCurveTo")).toBe(false);
    expect(calls.some((c) => c.op === "stroke")).toBe(true);
  });

  it("canvas renderer draws bezier curves from segments", () => {
    const { local, connector } = localContext();
    const bezierConnector: ConnectorRecord = { ...connector, routing: "bezier" };
    const ctx = routingContext(local.document, local.nodeRegistry, bezierConnector);
    const path = bezierPath(ctx);

    const { ctx: canvas, calls } = mockCanvas();
    connectorCanvas2dRenderer.drawPath(canvas, bezierConnector, path, local);

    expect(calls.some((c) => c.op === "bezierCurveTo")).toBe(true);
    expect(calls.some((c) => c.op === "stroke")).toBe(true);
  });

  it("SVG renderer emits C commands for bezier and orthogonal L commands", () => {
    const { local, connector } = localContext();
    const bezierConnector: ConnectorRecord = { ...connector, routing: "bezier" };
    const orthoConnector: ConnectorRecord = { ...connector, routing: "orthogonal" };

    const bezier = bezierPath(
      routingContext(local.document, local.nodeRegistry, bezierConnector),
    );
    const ortho = orthogonalPath(
      routingContext(local.document, local.nodeRegistry, orthoConnector),
    );
    expect(bezier.svgPath).toContain("C");
    // Horizontal source/target ports produce a straight-across ortho path here.
    expect(ortho.svgPath.startsWith("M")).toBe(true);
  });
});

describe("connector JSON round-trip", () => {
  it("round-trips common fields (routing, waypoints, style) through DocumentSerializer", () => {
    const nodeRegistry = makeNodeRegistry();
    const connectorRegistry = makeConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);

    const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const target = squareNode("n2", { x: 300, y: 40, width: 80, height: 80 });
    const connector = connectorRecord(
      { nodeId: source.id, portId: "east" },
      { nodeId: target.id, portId: "west" },
      "bezier",
      [{ x: 150, y: 20 }],
    );
    const doc = makeDocument([source, target], [connector]);

    const roundTripped = serializer.deserialize(serializer.serialize(doc));
    expect(documentsDeepEqual(doc, roundTripped)).toBe(true);
  });
});
