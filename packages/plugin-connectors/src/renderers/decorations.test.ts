// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DocumentSerializer,
  arrowHeadShape,
  defaultEdgePorts,
  documentsDeepEqual,
  labelAtPathMidpoint,
  resolvePortWorld,
  type ConnectorRecord,
  type DiagramDocument,
  type LocalRenderContext,
  type NodeRecord,
  type Point,
} from "@drwr/core";

import { bezierPath } from "../routing/bezier";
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
import { connectorArrowShapes, arrowSize, pathEndpointFrames } from "./decorations";

function unit(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  return { x: v.x / len, y: v.y / len };
}

interface CanvasCall {
  readonly op: string;
  readonly args: readonly unknown[];
}

function mockCanvas(): { ctx: CanvasRenderingContext2D; calls: CanvasCall[] } {
  const calls: CanvasCall[] = [];
  const record = (op: string) => (...args: unknown[]) => calls.push({ op, args });
  const ctx = {
    beginPath: record("beginPath"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    bezierCurveTo: record("bezierCurveTo"),
    arc: record("arc"),
    closePath: record("closePath"),
    stroke: record("stroke"),
    fill: record("fill"),
    fillRect: record("fillRect"),
    fillText: record("fillText"),
    measureText: (text: string) => ({ width: text.length * 6 }),
    save: record("save"),
    restore: record("restore"),
    setLineDash: () => {},
    strokeStyle: "",
    fillStyle: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe("arrowHeadShape (core geometry)", () => {
  it("places the triangle tip at the endpoint and aligns it to the direction", () => {
    const shape = arrowHeadShape({
      kind: "triangle",
      tip: { x: 100, y: 50 },
      direction: { x: 2, y: 0 },
      size: 10,
    });
    expect(shape.polygon).toHaveLength(3);
    expect(shape.polygon[0]).toEqual({ x: 100, y: 50 });
    // Base midpoint sits `size` behind the tip along the (unit) direction.
    const base = shape.polygon[1]!;
    const base2 = shape.polygon[2]!;
    const mid = { x: (base.x + base2.x) / 2, y: (base.y + base2.y) / 2 };
    expect(unit({ x: 100 - mid.x, y: 50 - mid.y })).toEqual({ x: 1, y: 0 });
  });

  it("returns a circle for the circle kind and nothing for none", () => {
    const circle = arrowHeadShape({
      kind: "circle",
      tip: { x: 0, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    expect(circle.circle?.radius).toBe(5);
    const none = arrowHeadShape({ kind: "none", tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, size: 10 });
    expect(none.polygon).toHaveLength(0);
    expect(none.circle).toBeUndefined();
  });
});

describe("connector decorations", () => {
  it("scales arrow size proportionally with stroke width", () => {
    expect(arrowSize(0)).toBe(0);
    expect(arrowSize(1)).toBe(6);
    expect(arrowSize(2)).toBe(10);
    expect(arrowSize(5)).toBe(25);
    expect(arrowSize(10)).toBe(50);
  });

  it("aligns the end arrow head to the path tangent on a rotated target node", () => {
    const registry = makeNodeRegistry();
    const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const target = squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }, { rotation: 90 });
    const connector: ConnectorRecord = {
      ...connectorRecord(
        { nodeId: source.id, portId: "east" },
        { nodeId: target.id, portId: "west" },
        "bezier",
      ),
      arrowEnd: "triangle",
    };
    const doc = makeDocument([source, target], [connector]);
    const path = bezierPath(routingContext(doc, registry, connector));

    const arrows = connectorArrowShapes(connector, path);
    expect(arrows.end).toBeDefined();

    // Filled tip sits on the attachment so the head meets the perimeter.
    const targetPort = resolvePortWorld(target, "west", defaultEdgePorts);
    const tip = arrows.end!.polygon[0]!;
    const frames = pathEndpointFrames(path.points);
    const tangentDir = unit(frames.end!.direction);
    expect(tip.x).toBeCloseTo(targetPort.position.x, 3);
    expect(tip.y).toBeCloseTo(targetPort.position.y, 3);

    // Arrow direction is parallel to the sampled end tangent.
    const arrowDir = unit({
      x: tip.x - (arrows.end!.polygon[1]!.x + arrows.end!.polygon[2]!.x) / 2,
      y: tip.y - (arrows.end!.polygon[1]!.y + arrows.end!.polygon[2]!.y) / 2,
    });
    expect(arrowDir.x).toBeCloseTo(tangentDir.x, 3);
    expect(arrowDir.y).toBeCloseTo(tangentDir.y, 3);
  });

  it("places the filled tip on the attachment point", () => {
    const registry = makeNodeRegistry();
    const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const target = squareNode("n2", { x: 200, y: 0, width: 80, height: 80 });
    const connector: ConnectorRecord = {
      ...connectorRecord(
        { nodeId: source.id, portId: "east" },
        { nodeId: target.id, portId: "west" },
      ),
      arrowEnd: "triangle",
      style: { stroke: "#000", strokeWidth: 4, strokeDasharray: "solid", opacity: 1 },
    };
    const doc = makeDocument([source, target], [connector]);
    const path = straightPath(routingContext(doc, registry, connector));
    const arrows = connectorArrowShapes(connector, path, connector.style.strokeWidth);
    const targetPort = resolvePortWorld(target, "west", defaultEdgePorts);
    const tip = arrows.end!.polygon[0]!;
    expect(tip.x).toBeCloseTo(targetPort.position.x, 5);
    expect(tip.y).toBeCloseTo(targetPort.position.y, 5);
  });

  it("omits arrow decoration when the endpoint kind is none", () => {
    const registry = makeNodeRegistry();
    const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
    const target = squareNode("n2", { x: 200, y: 0, width: 80, height: 80 });
    const connector = connectorRecord(
      { nodeId: source.id, portId: "east" },
      { nodeId: target.id, portId: "west" },
    );
    const doc = makeDocument([source, target], [connector]);
    const path = straightPath(routingContext(doc, registry, connector));
    const arrows = connectorArrowShapes(connector, path);
    expect(arrows.start).toBeUndefined();
    expect(arrows.end).toBeUndefined();
  });

  it("computes the arc-length midpoint of a path", () => {
    const mid = labelAtPathMidpoint([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    expect(mid).toEqual({ x: 50, y: 0 });
  });
});

describe("Property 5: Connector label at path midpoint", () => {
  it("label anchor equals midpoint plus offset", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ];
    const midpoint = labelAtPathMidpoint(points)!;
    const offset = { x: 4, y: -2 };
    expect({ x: midpoint.x + offset.x, y: midpoint.y + offset.y }).toEqual({ x: 104, y: -2 });
  });
});

function decoratedFixture(): {
  local: LocalRenderContext;
  connector: ConnectorRecord;
  path: ReturnType<typeof straightPath>;
} {
  const registry = makeNodeRegistry();
  const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 });
  const target = squareNode("n2", { x: 300, y: 0, width: 80, height: 80 });
  const connector: ConnectorRecord = {
    ...connectorRecord({ nodeId: source.id, portId: "east" }, { nodeId: target.id, portId: "west" }),
    arrowEnd: "triangle",
    arrowStart: "circle",
    label: { text: "flow" },
  };
  const local: LocalRenderContext = {
    document: makeDocument([source, target], [connector]),
    nodeRegistry: registry,
    connectorRegistry: makeConnectorRegistry(),
  };
  const path = straightPath(routingContext(local.document, registry, connector));
  return { local, connector, path };
}

describe("connector renderers with arrows and labels", () => {
  it("SVG renderer draws arrow heads and a label", () => {
    const { local, connector, path } = decoratedFixture();
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    connectorSvgRenderer.drawPath(group, connector, path, local);

    const arrowPaths = Array.from(group.querySelectorAll("path")).filter(
      (p) =>
        p.getAttribute("fill") !== "none" &&
        p.getAttribute("stroke-width") === String(connector.style.strokeWidth),
    );
    expect(arrowPaths.length).toBeGreaterThan(0);
    const arrowCircle = group.querySelector("circle");
    expect(arrowCircle?.getAttribute("stroke-width")).toBe(String(connector.style.strokeWidth));
    const text = group.querySelector("text");
    expect(text?.textContent).toBe("flow");
  });

  it("canvas renderer fills arrow heads and draws the label", () => {
    const { local, connector, path } = decoratedFixture();
    const { ctx, calls } = mockCanvas();
    connectorCanvas2dRenderer.drawPath(ctx, connector, path, local);

    expect(calls.some((c) => c.op === "stroke")).toBe(true);
    expect(calls.some((c) => c.op === "fill")).toBe(true);
    expect(calls.some((c) => c.op === "arc")).toBe(true);
    const label = calls.find((c) => c.op === "fillText");
    expect(label?.args[0]).toBe("flow");
  });
});

describe("arrow and label JSON round-trip", () => {
  it("round-trips arrowStart, arrowEnd, and labels through DocumentSerializer", () => {
    const nodeRegistry = makeNodeRegistry();
    const connectorRegistry = makeConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);

    const source: NodeRecord = {
      ...squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
      label: { text: "Start" },
    };
    const target = squareNode("n2", { x: 300, y: 40, width: 80, height: 80 });
    const connector: ConnectorRecord = {
      ...connectorRecord(
        { nodeId: source.id, portId: "east" },
        { nodeId: target.id, portId: "west" },
        "bezier",
        [{ x: 150, y: 20 }],
      ),
      arrowStart: "diamond",
      arrowEnd: "triangle",
      label: { text: "edge", offset: { x: 4, y: -6 } },
    };
    const doc: DiagramDocument = makeDocument([source, target], [connector]);

    const roundTripped = serializer.deserialize(serializer.serialize(doc));
    expect(documentsDeepEqual(doc, roundTripped)).toBe(true);
    const rtConnector = roundTripped.connectors[0]!;
    expect(rtConnector.arrowStart).toBe("diamond");
    expect(rtConnector.arrowEnd).toBe("triangle");
    expect(rtConnector.label?.text).toBe("edge");
    expect(roundTripped.nodes[0]!.label?.text).toBe("Start");
  });
});
