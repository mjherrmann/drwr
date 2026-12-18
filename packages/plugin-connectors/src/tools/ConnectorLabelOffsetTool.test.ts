// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  SELECT_TOOL_ID,
  ViewportController,
  asConnectorId,
  asNodeId,
  labelAtPathMidpoint,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "../plugin";
import { connectorRecord, squareNode } from "../testUtils";
import { CONNECTOR_LABEL_HANDLE_RADIUS } from "./connectorLabelGeometry";
import { createConnectorLabelOffsetTool } from "./ConnectorLabelOffsetTool";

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
  const connectorId = asConnectorId("c1");
  engine.documentStore.addConnector(
    connectorRecord({ nodeId: asNodeId("n1") }, { nodeId: asNodeId("n2") }, "straight", [], "c1"),
  );
  engine.documentStore.updateConnector(connectorId, {
    label: { text: "edge", offset: { x: 0, y: 0 } },
  });
  engine.setSelection({ nodeIds: [], connectorIds: [connectorId], groupIds: [] });
  engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);

  const container = document.createElement("div");
  container.style.width = "800px";
  container.style.height = "600px";
  document.body.appendChild(container);
  container.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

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
  interaction.mount(container);

  const midpoint = labelAtPathMidpoint([
    { x: 80, y: 40 },
    { x: 200, y: 40 },
  ])!;

  return { engine, container, connectorId, midpoint };
}

describe("ConnectorLabelOffsetTool", () => {
  it("commits an offset command after dragging the handle", () => {
    const { engine, container, connectorId, midpoint } = setupEngine();
    const execute = vi.spyOn(engine, "execute");

    container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: midpoint.x,
        clientY: midpoint.y,
      }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: midpoint.x + 12,
        clientY: midpoint.y + 8,
      }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", {
        clientX: midpoint.x + 12,
        clientY: midpoint.y + 8,
      }),
    );

    expect(execute).toHaveBeenCalledTimes(1);
    const command = execute.mock.calls[0]![0];
    expect(command).toMatchObject({ kind: "setLabel" });
    expect(engine.documentStore.getDocument().connectors[0]!.label?.offset).toEqual({
      x: 12,
      y: 8,
    });
    void connectorId;
    document.body.innerHTML = "";
  });

  it("cancels preview on Escape without executing a command", () => {
    const { engine, container, midpoint } = setupEngine();
    const execute = vi.spyOn(engine, "execute");

    container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: midpoint.x,
        clientY: midpoint.y,
      }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: midpoint.x + 10,
        clientY: midpoint.y,
      }),
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    expect(execute).not.toHaveBeenCalled();
    expect(engine.documentStore.getDocument().connectors[0]!.label?.offset).toEqual({ x: 0, y: 0 });
    document.body.innerHTML = "";
  });

  it("does not start a drag when the pointer misses the handle", () => {
    const tool = createConnectorLabelOffsetTool();
    expect(tool.id).toBe("connector-label-offset");
    expect(CONNECTOR_LABEL_HANDLE_RADIUS).toBeGreaterThan(0);

    const { engine, container, midpoint } = setupEngine();
    const execute = vi.spyOn(engine, "execute");

    container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: midpoint.x + CONNECTOR_LABEL_HANDLE_RADIUS + 20,
        clientY: midpoint.y,
      }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", {
        clientX: midpoint.x + CONNECTOR_LABEL_HANDLE_RADIUS + 20,
        clientY: midpoint.y,
      }),
    );

    expect(execute).not.toHaveBeenCalled();
    document.body.innerHTML = "";
  });

  it("does not start a drag when a node is also selected", () => {
    const { engine, container, midpoint } = setupEngine();
    engine.setSelection({
      nodeIds: [asNodeId("n1")],
      connectorIds: [asConnectorId("c1")], groupIds: []
    });
    const execute = vi.spyOn(engine, "execute");

    // Stay on the connector but outside n1's padded selection chrome (east handle ~144).
    const awayFromNodeChrome = { x: midpoint.x + 40, y: midpoint.y };
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: awayFromNodeChrome.x, clientY: awayFromNodeChrome.y }),
    );
    // Release on empty canvas so an accidental connect drag (near n2 west) cancels.
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 500, clientY: 500 }),
    );

    expect(execute).not.toHaveBeenCalled();
    document.body.innerHTML = "";
  });
});
