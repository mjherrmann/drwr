// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  SELECT_TOOL_ID,
  ViewportController,
  asNodeId,
  buildRoutingContext,
  createAddWaypointCommand,
  createMoveWaypointCommand,
  createRemoveWaypointCommand,
  type ConnectorId,
  type ConnectorRecord,
  type LocalRenderContext,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { defaultConnectorType } from "../connectorType";
import { connectorCanvas2dRenderer } from "../renderers/canvas2d";
import { connectorSvgRenderer } from "../renderers/svg";
import { connectorRecord, squareNode } from "../testUtils";
import {
  findNearestWaypoint,
  nearestSegmentInsertion,
  projectPointOntoSegment,
} from "./waypointGeometry";
import { WAYPOINT_TOOL_ID } from "./WaypointTool";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

function pointerEvent(
  type: string,
  init: { clientX: number; clientY: number; button?: number; pointerId?: number },
): PointerEvent {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
}

function mouseEvent(
  type: string,
  init: { clientX: number; clientY: number; button?: number },
): MouseEvent {
  return new MouseEvent(type, { bubbles: true, button: 0, ...init });
}

function contextMenuEvent(clientX: number, clientY: number): MouseEvent {
  return new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX,
    clientY,
  });
}

function setupEngine(routing: ConnectorRecord["routing"] = "straight") {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  // Existing interaction tests assert raw world coords; snap is covered separately.
  engine.setGridSnapEnabled(false);

  engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));
  const connector = connectorRecord(
    { nodeId: asNodeId("n1"), portId: "east" },
    { nodeId: asNodeId("n2"), portId: "west" },
    routing,
  );
  engine.documentStore.addConnector(connector);
  engine.setSelection({ nodeIds: [], connectorIds: [connector.id], groupIds: [] });
  engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);

  const viewportController = new ViewportController(engine);
  const hitTester = new DefaultHitTester(
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
  );
  const interaction = new InteractionController(
    engine,
    viewportController,
    hitTester,
    engine.pluginHost.toolRegistry,
  );
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  container.setPointerCapture = () => {};
  container.releasePointerCapture = () => {};
  interaction.mount(container);

  return { engine, interaction, container, connectorId: connector.id };
}

describe("waypoint geometry helpers", () => {
  it("finds the nearest waypoint within the hit radius", () => {
    const waypoints = [
      { x: 10, y: 10 },
      { x: 100, y: 100 },
    ];
    expect(findNearestWaypoint(waypoints, { x: 12, y: 9 })?.index).toBe(0);
    expect(findNearestWaypoint(waypoints, { x: 400, y: 400 })).toBeNull();
  });

  it("projects a point onto a segment, clamped to its ends", () => {
    const proj = projectPointOntoSegment({ x: 50, y: 30 }, { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(proj.point).toEqual({ x: 50, y: 0 });
    expect(proj.distance).toBeCloseTo(30);
  });

  it("returns the segment insertion index and projected point", () => {
    const knots = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const insertion = nearestSegmentInsertion(knots, { x: 100, y: 55 });
    expect(insertion?.index).toBe(1);
    expect(insertion?.point.x).toBeCloseTo(100);
    expect(insertion?.point.y).toBeCloseTo(55);
  });
});

describe("WaypointTool interaction", () => {
  it("does not insert a waypoint on plain double-click (reserved for label edit)", () => {
    const { engine, interaction, container } = setupEngine("straight");

    container.dispatchEvent(mouseEvent("dblclick", { clientX: 140, clientY: 40 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("removes a waypoint on right-click via InteractionController", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));
    expect(engine.commandHistory.pastCount).toBe(1);

    container.dispatchEvent(contextMenuEvent(140, 40));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(2);

    interaction.unmount();
    container.remove();
  });

  it("still removes a waypoint after tiny secondary-button jitter (trackpad)", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));
    expect(engine.commandHistory.pastCount).toBe(1);

    // Simulate macOS/Chrome trackpad secondary click: right button arms pan,
    // a few pixels of noise crosses the pan threshold, then contextmenu fires.
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 2 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 145, clientY: 44, button: 2 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 145, clientY: 44, button: 2 }),
    );
    container.dispatchEvent(contextMenuEvent(145, 44));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(2);

    interaction.unmount();
    container.remove();
  });

  it("does not remove a waypoint when right-click misses handles", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));
    const before = engine.commandHistory.pastCount;

    container.dispatchEvent(contextMenuEvent(10, 10));

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toHaveLength(1);
    expect(engine.commandHistory.pastCount).toBe(before);

    interaction.unmount();
    container.remove();
  });

  it("previews a waypoint under the pointer while path-dragging before release", () => {
    const { engine, interaction, container } = setupEngine("straight");
    const tool = engine.pluginHost.toolRegistry.get(WAYPOINT_TOOL_ID);
    expect(tool).toBeDefined();
    const ctx = interaction.createToolContext(container);

    tool!.onPointerDown!(
      pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }),
      ctx,
    );
    tool!.onPointerMove!(
      pointerEvent("pointermove", { clientX: 140, clientY: 50 }),
      ctx,
    );

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(1);
    expect(connector.waypoints[0]).toEqual({ x: 140, y: 50 });
    expect(engine.commandHistory.pastCount).toBe(0);

    tool!.onPointerMove!(
      pointerEvent("pointermove", { clientX: 140, clientY: 80 }),
      ctx,
    );
    expect(engine.documentStore.getDocument().connectors[0]!.waypoints[0]).toEqual({
      x: 140,
      y: 80,
    });

    tool!.onPointerUp!(
      pointerEvent("pointerup", { clientX: 140, clientY: 80 }),
      ctx,
    );

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints[0]).toEqual({
      x: 140,
      y: 80,
    });
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("cancels path-drag insert preview when release travel stays below threshold", () => {
    const { engine, interaction, container } = setupEngine("straight");
    const tool = engine.pluginHost.toolRegistry.get(WAYPOINT_TOOL_ID);
    const ctx = interaction.createToolContext(container);

    tool!.onPointerDown!(
      pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }),
      ctx,
    );
    tool!.onPointerMove!(
      pointerEvent("pointermove", { clientX: 141, clientY: 40 }),
      ctx,
    );

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toHaveLength(0);

    tool!.onPointerUp!(
      pointerEvent("pointerup", { clientX: 142, clientY: 40 }),
      ctx,
    );

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("inserts a waypoint when dragging from the connector path", () => {
    const { engine, interaction, container } = setupEngine("straight");
    const tool = engine.pluginHost.toolRegistry.get(WAYPOINT_TOOL_ID);
    expect(tool).toBeDefined();
    const ctx = interaction.createToolContext(container);

    tool!.onPointerDown!(
      pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }),
      ctx,
    );
    tool!.onPointerMove!(
      pointerEvent("pointermove", { clientX: 140, clientY: 50 }),
      ctx,
    );
    tool!.onPointerUp!(
      pointerEvent("pointerup", { clientX: 140, clientY: 50 }),
      ctx,
    );

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(1);
    expect(connector.waypoints[0]!.x).toBeCloseTo(140);
    expect(connector.waypoints[0]!.y).toBeCloseTo(50);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("inserts a waypoint via InteractionController path drag dispatch", () => {
    const { engine, interaction, container } = setupEngine("straight");

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 50 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 50 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(1);
    expect(connector.waypoints[0]).toEqual({ x: 140, y: 50 });

    interaction.unmount();
    container.remove();
  });

  it("inserts a waypoint on a bezier curve away from the endpoint chord", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.setGridSnapEnabled(false);

    engine.documentStore.addNode(
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }, { rotation: 90 }),
    );
    engine.documentStore.addNode(squareNode("n2", { x: 300, y: 0, width: 80, height: 80 }));
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "bezier",
    );
    engine.documentStore.addConnector(connector);

    const doc = engine.documentStore.getDocument();
    const routing = buildRoutingContext(doc, engine.pluginHost.nodeRegistry, connector)!;
    const path = defaultConnectorType.computePath(routing);
    const sample = path.points[Math.floor(path.points.length / 2)]!;
    const chord = projectPointOntoSegment(sample, routing.sourcePoint, routing.targetPoint);
    expect(chord.distance).toBeGreaterThan(8);

    engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);
    const interaction = new InteractionController(
      engine,
      new ViewportController(engine),
      new DefaultHitTester(
        engine.pluginHost.nodeRegistry,
        engine.pluginHost.connectorRegistry,
      ),
      engine.pluginHost.toolRegistry,
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
    interaction.mount(container);

    const sx = Math.round(sample.x);
    const sy = Math.round(sample.y);
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: sx, clientY: sy, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: sx, clientY: sy + 12 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: sx, clientY: sy + 12 }));

    const updated = engine.documentStore.getDocument().connectors[0]!;
    expect(updated.waypoints).toHaveLength(1);
    expect(updated.waypoints[0]!.x).toBeCloseTo(sx);
    expect(updated.waypoints[0]!.y).toBeCloseTo(sy + 12);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("starts path drag when pressing an unselected connector path", () => {
    const { engine, interaction, container } = setupEngine("bezier");
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 50 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 50 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(1);
    expect(engine.getSelection().connectorIds).toContain(connector.id);

    interaction.unmount();
    container.remove();
  });

  it("does not insert a waypoint when path drag travel is below threshold", () => {
    const { engine, interaction, container } = setupEngine("straight");

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 142, clientY: 40 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("drags an existing waypoint handle as a single history entry", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));
    expect(engine.commandHistory.pastCount).toBe(1);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 90 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 90 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints[0]).toEqual({ x: 140, y: 90 });
    // Add (1) + one coalesced move (1).
    expect(engine.commandHistory.pastCount).toBe(2);

    interaction.unmount();
    container.remove();
  });

  it("stores a free orthogonal waypoint under the pointer (no axis lock)", () => {
    const { engine, interaction, container, connectorId } = setupEngine("orthogonal");
    // Insert a waypoint on the (80,40)->(200,40) span.
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 175, clientY: 95 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 175, clientY: 95 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints[0]).toEqual({ x: 175, y: 95 });

    interaction.unmount();
    container.remove();
  });

  it("snaps waypoint move and path-drag-insert when snap is enabled", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.updateGrid({ gridUnitPx: 16, snapEnabled: true });
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 144, y: 48 }));

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 144, clientY: 48, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 160, clientY: 70 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 160, clientY: 70 }));

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints[0]).toEqual({
      x: 160,
      y: 64,
    });

    engine.execute(createRemoveWaypointCommand(engine.documentStore, connectorId, 0));
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 55 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 55 }));

    const inserted = engine.documentStore.getDocument().connectors[0]!.waypoints[0]!;
    expect(inserted).toEqual({ x: 144, y: 48 });

    interaction.unmount();
    container.remove();
  });

  it("keeps raw world coords for path-drag-insert when snap is disabled", () => {
    const { engine, interaction, container } = setupEngine("straight");
    expect(engine.documentStore.getDocument().grid.snapEnabled).toBe(false);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 55 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 55 }));

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints[0]).toEqual({
      x: 140,
      y: 55,
    });

    interaction.unmount();
    container.remove();
  });

  it("does not push a history entry when the drag ends where it started", () => {
    const { engine, interaction, container, connectorId } = setupEngine("straight");
    engine.execute(createAddWaypointCommand(connectorId, 0, { x: 140, y: 40 }));
    const before = engine.commandHistory.pastCount;

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 40 }));

    expect(engine.commandHistory.pastCount).toBe(before);

    interaction.unmount();
    container.remove();
  });
});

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

function computePath(engine: DiagramEngine, connectorId: ConnectorId) {
  const doc = engine.documentStore.getDocument();
  const connector = doc.connectors.find((c) => c.id === connectorId)!;
  const routing = buildRoutingContext(doc, engine.pluginHost.nodeRegistry, connector)!;
  return { connector, path: defaultConnectorType.computePath(routing) };
}

describe("Property 5: waypoint edit lifecycle", () => {
  it("add -> move -> delete updates waypoints and path geometry on both backends", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
    engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "orthogonal",
    );
    engine.documentStore.addConnector(connector);

    const local: LocalRenderContext = {
      document: engine.documentStore.getDocument(),
      nodeRegistry: engine.pluginHost.nodeRegistry,
      connectorRegistry: engine.pluginHost.connectorRegistry,
    };

    const svgContains = (px: number, py: number): boolean => {
      const { connector: c, path } = computePath(engine, connector.id);
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      connectorSvgRenderer.drawPath(group, c, path, local);
      const d = group.querySelector("path")!.getAttribute("d")!;
      return d.includes(String(px)) && d.includes(String(py));
    };
    const canvasHits = (px: number, py: number): boolean => {
      const { connector: c, path } = computePath(engine, connector.id);
      const { ctx, calls } = mockCanvas();
      connectorCanvas2dRenderer.drawPath(ctx, c, path, local);
      return calls.some((call) => call.args[0] === px && call.args[1] === py);
    };

    // Add.
    engine.execute(createAddWaypointCommand(connector.id, 0, { x: 140, y: 100 }));
    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toEqual([
      { x: 140, y: 100 },
    ]);
    expect(computePath(engine, connector.id).path.points).toContainEqual({ x: 140, y: 100 });
    expect(svgContains(140, 100)).toBe(true);
    expect(canvasHits(140, 100)).toBe(true);

    // Move.
    engine.execute(createMoveWaypointCommand(engine.documentStore, connector.id, 0, { x: 140, y: 60 }));
    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toEqual([
      { x: 140, y: 60 },
    ]);
    expect(computePath(engine, connector.id).path.points).toContainEqual({ x: 140, y: 60 });
    expect(svgContains(140, 60)).toBe(true);
    expect(canvasHits(140, 60)).toBe(true);

    // Delete.
    engine.execute(createRemoveWaypointCommand(engine.documentStore, connector.id, 0));
    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toEqual([]);
    const finalPoints = computePath(engine, connector.id).path.points;
    expect(finalPoints).not.toContainEqual({ x: 140, y: 60 });
    // Straight-across ports leave a direct source->target path.
    expect(finalPoints[0]).toEqual({ x: 80, y: 40 });
    expect(finalPoints[finalPoints.length - 1]).toEqual({ x: 200, y: 40 });
  });

  it("emits connector:waypoint:* events for add, move, and remove", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
    engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));
    const connector = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "straight",
    );
    engine.documentStore.addConnector(connector);

    const events: string[] = [];
    engine.eventBus.on("connector:waypoint:added", () => events.push("added"));
    engine.eventBus.on("connector:waypoint:moved", () => events.push("moved"));
    engine.eventBus.on("connector:waypoint:removed", () => events.push("removed"));

    engine.execute(createAddWaypointCommand(connector.id, 0, { x: 140, y: 40 }));
    engine.execute(createMoveWaypointCommand(engine.documentStore, connector.id, 0, { x: 140, y: 80 }));
    engine.execute(createRemoveWaypointCommand(engine.documentStore, connector.id, 0));

    expect(events).toEqual(["added", "moved", "removed"]);
  });

  it("does not insert a waypoint when mixed node and connector are selected", () => {
    const { engine, interaction, container } = setupEngine("straight");
    engine.setSelection({
      nodeIds: [asNodeId("n1")],
      connectorIds: [engine.documentStore.getDocument().connectors[0]!.id], groupIds: []
    });

    // Mid-connector away from n1's east resize handle (~144 at SELECTION_BOX_PADDING=64).
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 170, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 170, clientY: 50 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 170, clientY: 50 }));

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("does not insert a waypoint when two connectors are selected", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
    engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));
    engine.documentStore.addNode(squareNode("n3", { x: 400, y: 0, width: 80, height: 80 }));
    const c1 = connectorRecord(
      { nodeId: asNodeId("n1"), portId: "east" },
      { nodeId: asNodeId("n2"), portId: "west" },
      "straight",
      [],
      "c1",
    );
    const c2 = connectorRecord(
      { nodeId: asNodeId("n2"), portId: "east" },
      { nodeId: asNodeId("n3"), portId: "west" },
      "straight",
      [],
      "c2",
    );
    engine.documentStore.addConnector(c1);
    engine.documentStore.addConnector(c2);
    engine.setSelection({ nodeIds: [], connectorIds: [c1.id, c2.id], groupIds: [] });

    const interaction = new InteractionController(
      engine,
      new ViewportController(engine),
      new DefaultHitTester(
        engine.pluginHost.nodeRegistry,
        engine.pluginHost.connectorRegistry,
      ),
      engine.pluginHost.toolRegistry,
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
    interaction.mount(container);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 140, clientY: 50 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 140, clientY: 50 }));

    expect(engine.documentStore.getDocument().connectors[0]!.waypoints).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });
});
