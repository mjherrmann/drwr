// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  SELECT_TOOL_ID,
  ViewportController,
  asNodeId,
  createLockSelectionCommand,
  createUnlockSelectionCommand,
  freeEndpoint,
  snapPoint,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { getConnectPreviewState } from "./connectPreviewState";
import { connectorRecord, squareNode } from "../testUtils";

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

function setupHarness() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);

  engine.documentStore.addNode(squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }));
  engine.documentStore.addNode(squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }));
  const connector = connectorRecord(
    { nodeId: asNodeId("n1"), portId: "east" },
    { nodeId: asNodeId("n2"), portId: "west" },
  );
  engine.documentStore.addConnector(connector);
  engine.setSelection({ nodeIds: [], connectorIds: [connector.id], groupIds: [] });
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

  return { engine, interaction, container, connectorId: connector.id };
}

describe("EndpointReconnectTool", () => {
  it("reconnects the source endpoint to another port on the same node", () => {
    const { engine, interaction, container } = setupHarness();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 40, clientY: 0 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "north" });
    expect(connector.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" });
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("reconnects the target endpoint to a port on another node", () => {
    const { engine, interaction, container } = setupHarness();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 200, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 240, clientY: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 240, clientY: 0 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "north" });

    interaction.unmount();
    container.remove();
  });

  it("does not start a new connector when pointer-down hits a selected endpoint", () => {
    const { engine, interaction, container } = setupHarness();
    const before = engine.documentStore.getDocument().connectors.length;

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 80, clientY: 40 }));

    expect(engine.documentStore.getDocument().connectors).toHaveLength(before);

    interaction.unmount();
    container.remove();
  });

  it("cancels when released on the opposite endpoint port", () => {
    const { engine, interaction, container } = setupHarness();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 200, clientY: 40 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source.kind === "port" && connector.source.portId).toBe("east");
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("reconnects onto the opposite endpoint node at a different port", () => {
    const { engine, interaction, container } = setupHarness();

    // Drag source (n1.east) onto n2.north — same node as opposite, different port.
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 240, clientY: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 240, clientY: 0 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "north" });
    expect(connector.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" });
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("does not reconnect when a node is also selected", () => {
    const { engine, interaction, container } = setupHarness();
    engine.setSelection({
      nodeIds: [asNodeId("n1")],
      connectorIds: [engine.documentStore.getDocument().connectors[0]!.id], groupIds: []
    });

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 0 }));
    // Release off-port so Connection_Tool also cancels; reconnect must not have run.
    // (Resize/move may still claim the enlarged touch hit near the east edge.)
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 500, clientY: 500 }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" });
    expect(connector.target).toEqual({ kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" });

    interaction.unmount();
    container.remove();
  });

  it("reconnects when releasing over a shape body", () => {
    const { engine, interaction, container } = setupHarness();
    // Drag source onto n2 body — attaches to an eligible n2 port (not the excluded west).
    const n2Center = { x: 240, y: 40 };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: n2Center.x, clientY: n2Center.y }),
    );
    // Preview follows the pointer over the body — no port snap until drop.
    expect(getConnectPreviewState()?.nearestTarget).toBeNull();

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: n2Center.x, clientY: n2Center.y }),
    );

    const connector = engine.documentStore.getDocument().connectors[0]!;
    const reconnSrc = connector.source;
    expect(reconnSrc.kind === "port" && reconnSrc.nodeId).toBe(asNodeId("n2"));
    expect(reconnSrc.kind === "port" && reconnSrc.portId).not.toBe("west");
    expect(connector.target).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("n2"),
      portId: "west",
    });

    interaction.unmount();
    container.remove();
  });
});

describe("EndpointReconnectTool free-end grid snap", () => {
  function setupFreeLineHarness() {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.registerPlugin(connectorsPlugin);
    engine.updateGrid({ gridUnitPx: 16, snapEnabled: true });

    const connector = connectorRecord(
      freeEndpoint({ x: 16, y: 16 }),
      freeEndpoint({ x: 160, y: 16 }),
    );
    engine.documentStore.addConnector(connector);
    engine.setSelection({ nodeIds: [], connectorIds: [connector.id], groupIds: [] });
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

    return { engine, interaction, container, connectorId: connector.id };
  }

  it("live preview and commit snap a free endpoint to the grid", () => {
    const { engine, interaction, container } = setupFreeLineHarness();
    const gridUnit = engine.getEffectiveGridUnit();
    const raw = { x: 37, y: 53 };
    const expected = snapPoint(raw, gridUnit);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 16, clientY: 16, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: raw.x, clientY: raw.y }),
    );

    const preview = getConnectPreviewState();
    expect(preview?.phase).toBe("dragging");
    expect(preview?.previewSourcePoint).toEqual(expected);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: raw.x, clientY: raw.y }));

    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.source).toEqual({ kind: "free", position: expected });
    expect(connector.target).toEqual({ kind: "free", position: { x: 160, y: 16 } });

    interaction.unmount();
    container.remove();
  });

  it("snap off keeps the free endpoint at the raw pointer position", () => {
    const { engine, interaction, container } = setupFreeLineHarness();
    engine.updateGrid({ gridUnitPx: engine.documentStore.getDocument().grid.gridUnitPx, snapEnabled: false });
    const raw = { x: 37, y: 53 };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 16, clientY: 16, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: raw.x, clientY: raw.y }),
    );
    expect(getConnectPreviewState()?.previewSourcePoint).toEqual(raw);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: raw.x, clientY: raw.y }));

    expect(engine.documentStore.getDocument().connectors[0]!.source).toEqual({
      kind: "free",
      position: raw,
    });

    interaction.unmount();
    container.remove();
  });
});

describe("EndpointReconnectTool Attach_Gate", () => {
  it("refuses reconnect onto a locked member port and succeeds after unlock", () => {
    const { engine, interaction, container } = setupHarness();

    // Lock n1 so reconnecting source onto another port of n1 is rejected.
    const lockSelection = {
      nodeIds: [asNodeId("n1")],
      connectorIds: [] as const,
      groupIds: [] as const,
    };
    engine.setSelection(lockSelection);
    const lockCmd = createLockSelectionCommand(engine.documentStore, lockSelection);
    expect(lockCmd).not.toBeNull();
    engine.execute(lockCmd!);

    const connectorId = engine.documentStore.getDocument().connectors[0]!.id;
    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });
    const pastAfterLock = engine.commandHistory.pastCount;
    const sourceBefore = { ...engine.documentStore.getDocument().connectors[0]!.source };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 40, clientY: 0 }));

    expect(engine.documentStore.getDocument().connectors[0]!.source).toEqual(sourceBefore);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);

    const lockedGroupId = engine.documentStore.getDocument().groups![0]!.id;
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [lockedGroupId] });
    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 40, clientY: 0 }));

    expect(engine.documentStore.getDocument().connectors[0]!.source).toEqual({
      kind: "port" as const, nodeId: asNodeId("n1"),
      portId: "north",
    });

    interaction.unmount();
    container.remove();
  });
});
