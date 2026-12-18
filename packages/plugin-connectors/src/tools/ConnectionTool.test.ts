// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  adaptivePerimeterPorts,
  asNodeId,
  createLockSelectionCommand,
  createUnlockSelectionCommand,
  DEFAULT_GRID_UNIT_PX,
  resolvePortWorldFromRegistry,
  SELECT_TOOL_ID,
  ViewportController,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { getConnectPreviewState } from "./connectPreviewState";
import { CONNECTION_TOOL_ID } from "./ConnectionTool";
import { squareNode } from "../testUtils";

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

function setupEngine() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);

  engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));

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
  interaction.mount(container);

  return { engine, interaction, container };
}

function collectPreviewEvents(engine: DiagramEngine): Array<unknown> {
  const events: unknown[] = [];
  engine.eventBus.on("connectPreview:changed", (payload) => events.push(payload));
  return events;
}

// Port world positions for the fixture: n1 east = (80, 40), n2 west = (200, 40).
const N1_EAST = { x: 80, y: 40 };
const N2_WEST = { x: 200, y: 40 };
// Corner ports: n1 nw = (0, 0), n2 ne = (280, 0).
const N1_NW = { x: 0, y: 0 };
const N2_NE = { x: 280, y: 0 };

describe("ConnectionTool", () => {
  it("creates a connector when dragging from a source port to a target port", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: "east" });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: "west" });
    expect(connectors[0]!.routing).toBe("bezier");
    expect(engine.commandHistory.pastCount).toBe(1);
    expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe("select");

    interaction.unmount();
    container.remove();
  });

  it("stays on select and clears preview after a successful connect", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe("select");
    expect(getConnectPreviewState()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("does not select the source node when pointer down starts a connection drag", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );

    expect(engine.getSelection().nodeIds).toEqual([]);
    expect(getConnectPreviewState()?.phase).toBe("dragging");

    interaction.unmount();
    container.remove();
  });

  it("stays on select and clears preview after releasing off-port", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 500, clientY: 500 }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
    expect(engine.pluginHost.toolRegistry.getActiveToolId()).toBe("select");

    interaction.unmount();
    container.remove();
  });

  it("emits connectPreview:changed on pointer move during drag (Task 7.5)", () => {
    const { engine, interaction, container } = setupEngine();
    const previewEvents = collectPreviewEvents(engine);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 140, clientY: 40 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    const moveEvents = previewEvents.filter(
      (payload) =>
        payload !== null &&
        typeof payload === "object" &&
        "preview" in payload &&
        (payload as { preview: unknown }).preview !== null,
    );
    expect(moveEvents.length).toBeGreaterThan(0);
    expect(previewEvents.at(-1)).toEqual({ preview: null });

    interaction.unmount();
    container.remove();
  });

  it("cancels when released away from any port", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 500, clientY: 500 }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    interaction.unmount();
    container.remove();
  });

  it("creates a connector between two ports on the same node", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    // Release on n1's south port (same node, different port).
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 40, clientY: 80 }));

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "south" });

    interaction.unmount();
    container.remove();
  });

  it("rejects connecting a port back to the same port", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: N1_EAST.x, clientY: N1_EAST.y }),
    );

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    interaction.unmount();
    container.remove();
  });

  it("does not start a drag when pointer down misses all ports", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 500, clientY: 500, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    interaction.unmount();
    container.remove();
  });

  it("creates a connector when dropping on circle perimeter attachment points", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);

    const circle1 = squareNode("c1", { x: 0, y: 0, width: 200, height: 200 }, { type: "circle" });
    const circle2 = squareNode("c2", { x: 280, y: 0, width: 200, height: 200 }, { type: "circle" });
    engine.documentStore.addNode(circle1);
    engine.documentStore.addNode(circle2);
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
    interaction.mount(container);

    // Create path snaps to live circle offer entries (equal-chord silhouette), not legacy *-q1/*-q2.
    const registry = engine.pluginHost.nodeRegistry;
    const offer1 = registry.get("circle")!.getPorts(circle1, { effectiveGridUnit: DEFAULT_GRID_UNIT_PX });
    const offer2 = registry.get("circle")!.getPorts(circle2, { effectiveGridUnit: DEFAULT_GRID_UNIT_PX });
    const sourcePortId = offer1.find((p) => p.id.startsWith("p:e:"))!.id;
    const targetPortId = offer2.find((p) => p.id.startsWith("p:w:"))!.id;
    const sourceAttach = resolvePortWorldFromRegistry(registry, circle1, sourcePortId).position;
    const targetAttach = resolvePortWorldFromRegistry(registry, circle2, targetPortId).position;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: sourceAttach.x, clientY: sourceAttach.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: targetAttach.x, clientY: targetAttach.y }),
    );

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "c1", portId: sourcePortId });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "c2", portId: targetPortId });
    const src = connectors[0]!.source;
    const tgt = connectors[0]!.target;
    expect(src.kind === "port" && src.portId).not.toMatch(/-q[12]$/);
    expect(tgt.kind === "port" && tgt.portId).not.toMatch(/-q[12]$/);

    interaction.unmount();
    container.remove();
  });

  it("persists offer entry ids (named or parametric) and does not mint legacy quarters", () => {
    const { engine, interaction, container } = setupEngine();
    // Default 80×80 fixtures stay at corners+cardinals under DEFAULT_GRID_UNIT;
    // enlarge so a parametric east stop is offered (edge > MAJOR × unit).
    engine.documentStore.updateNode(asNodeId("n1"), {
      bounds: { x: 0, y: 0, width: 200, height: 200 },
    });
    engine.documentStore.updateNode(asNodeId("n2"), {
      bounds: { x: 280, y: 0, width: 80, height: 80 },
    });
    const n1 = engine.documentStore.getDocument().nodes.find((n) => n.id === "n1")!;
    const n2 = engine.documentStore.getDocument().nodes.find((n) => n.id === "n2")!;
    const offer = adaptivePerimeterPorts(n1, DEFAULT_GRID_UNIT_PX);
    const parametricId = offer.find((p) => p.id.startsWith("p:e:"))!.id;
    const registry = engine.pluginHost.nodeRegistry;
    const source = resolvePortWorldFromRegistry(registry, n1, parametricId).position;
    const target = resolvePortWorldFromRegistry(registry, n2, "west").position;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: source.x, clientY: source.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: target.x, clientY: target.y }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: parametricId });
    expect(connector.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: "west" });
    const connSrc = connector.source;
    const connTgt = connector.target;
    expect(connSrc.kind === "port" && connSrc.portId).not.toMatch(/-q[12]$/);
    expect(connTgt.kind === "port" && connTgt.portId).not.toMatch(/-q[12]$/);

    interaction.unmount();
    container.remove();
  });

  it("creates a connector between corner ports nw and ne", () => {
    const { engine, interaction, container } = setupEngine();
    const added = vi.fn();
    engine.eventBus.on("connector:added", added);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_NW.x, clientY: N1_NW.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_NE.x, clientY: N2_NE.y }));

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: "nw" });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: "ne" });
    expect(added).toHaveBeenCalledOnce();
    expect(added).toHaveBeenCalledWith({ connectorId: connectors[0]!.id });

    interaction.unmount();
    container.remove();
  });

  it("applies session connector defaults on creation", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setConnectorAuthoringDefaults({ routing: "bezier", arrowEnd: "triangle" });

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.routing).toBe("bezier");
    expect(connector.arrowEnd).toBe("triangle");
    expect(connector.arrowStart).toBe("none");

    interaction.unmount();
    container.remove();
  });

  it("does not activate when connect tool is active instead of select", () => {
    const { engine, interaction, container } = setupEngine();
    engine.pluginHost.toolRegistry.setActiveToolId(CONNECTION_TOOL_ID);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    interaction.unmount();
    container.remove();
  });

  it("starts and completes a connection from a selection-revealed port (touch)", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    // No hover — Touch_Port_Reveal would show ports; magnet hit still starts connect.
    expect(engine.getHoveredNodeId()).toBeNull();

    container.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
        clientX: N1_EAST.x,
        clientY: N1_EAST.y,
      }),
    );
    expect(getConnectPreviewState()?.phase).toBe("dragging");

    container.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
        clientX: N2_WEST.x,
        clientY: N2_WEST.y,
      }),
    );
    expect(getConnectPreviewState()?.nearestTarget?.endpoint).toEqual({
      kind: "port" as const, nodeId: asNodeId("n2"),
      portId: "west",
    });

    container.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
        clientX: N2_WEST.x,
        clientY: N2_WEST.y,
      }),
    );

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: "east" });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: "west" });

    interaction.unmount();
    container.remove();
  });

  it("port drag in multi-select claims connect exclusively (does not move selection)", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setSelection({
      nodeIds: [asNodeId("n1"), asNodeId("n2")],
      connectorIds: [], groupIds: []
    });
    const n1Before = engine.documentStore.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!;
    const startBounds = { ...n1Before.bounds };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.gestureSession.kind).toBe("connect");
    expect(getConnectPreviewState()?.phase).toBe("dragging");

    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: N1_EAST.x + 40, clientY: N1_EAST.y + 30 }),
    );
    const n1Mid = engine.documentStore.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!;
    expect(n1Mid.bounds).toEqual(startBounds);

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }),
    );
    expect(engine.gestureSession.isActive()).toBe(false);
    expect(engine.documentStore.getDocument().connectors).toHaveLength(1);
    const n1After = engine.documentStore.getDocument().nodes.find((n) => n.id === asNodeId("n1"))!;
    expect(n1After.bounds).toEqual(startBounds);

    interaction.unmount();
    container.remove();
  });
});

describe("ConnectionTool Attach_Gate", () => {
  it("refuses attach onto locked member ports and succeeds after unlock", () => {
    const { engine, interaction, container } = setupEngine();
    const selection = {
      nodeIds: [asNodeId("n2")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(selection);
    const lockCmd = createLockSelectionCommand(engine.documentStore, selection);
    expect(lockCmd).not.toBeNull();
    engine.execute(lockCmd!);
    const pastAfterLock = engine.commandHistory.pastCount;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);

    // Unlock n2 via selecting the locked unit then unlock.
    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(1);

    interaction.unmount();
    container.remove();
  });

  it("refuses starting a connection from a locked member port", () => {
    const { engine, interaction, container } = setupEngine();
    const selection = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(selection);
    const lockCmd = createLockSelectionCommand(engine.documentStore, selection);
    expect(lockCmd).not.toBeNull();
    engine.execute(lockCmd!);
    const pastAfterLock = engine.commandHistory.pastCount;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(false);
    container.dispatchEvent(pointerEvent("pointerup", { clientX: N2_WEST.x, clientY: N2_WEST.y }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);

    interaction.unmount();
    container.remove();
  });

  it("creates a connector when releasing over a shape body (closest port to origin)", () => {
    const { engine, interaction, container } = setupEngine();
    // n2 center (240, 40) — west port is closest to n1 east origin.
    const n2Center = { x: 240, y: 40 };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: n2Center.x, clientY: n2Center.y }),
    );
    // Live preview follows the pointer over the body — no port snap until drop.
    expect(getConnectPreviewState()?.nearestTarget).toBeNull();
    expect(getConnectPreviewState()?.previewTargetPoint).toEqual(n2Center);
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: n2Center.x, clientY: n2Center.y }),
    );

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.target).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("n2"),
      portId: "west",
    });

    interaction.unmount();
    container.remove();
  });

  it("body fallback attaches only to the top-layer overlapping shape", () => {
    const { engine, interaction, container } = setupEngine();
    engine.documentStore.addNode(
      squareNode("buried", { x: 200, y: 0, width: 80, height: 80 }, { zIndex: 0 }),
    );
    engine.documentStore.updateNode(asNodeId("n2"), { zIndex: 2 });

    const n2Center = { x: 240, y: 40 };
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: n2Center.x, clientY: n2Center.y }),
    );

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    const endTarget = connectors[0]!.target;
    expect(endTarget.kind === "port" && endTarget.nodeId).toBe(asNodeId("n2"));

    interaction.unmount();
    container.remove();
  });

  it("cancels when releasing over empty canvas", () => {
    const { engine, interaction, container } = setupEngine();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: N1_EAST.x, clientY: N1_EAST.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 500, clientY: 500 }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(0);

    interaction.unmount();
    container.remove();
  });
});
