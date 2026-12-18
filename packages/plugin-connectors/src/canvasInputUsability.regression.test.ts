/**
 * Canvas-input-usability task 11.1 — non-regression smoke.
 * Validates: Requirements 11.1, 11.2 (right-button pan; representative hover-connect).
 */
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import {
  DefaultHitTester,
  DiagramEngine,
  InteractionController,
  SELECT_TOOL_ID,
  ViewportController,
  asNodeId,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";

import { connectorsPlugin } from "./plugin";
import { squareNode } from "./testUtils";

{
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
  container.setPointerCapture = vi.fn();
  container.releasePointerCapture = vi.fn();
  interaction.mount(container);

  return { engine, interaction, container };
}

describe("canvas-input-usability regression smoke (11.1)", () => {
  it("right-button empty-space drag still pans (Property 6 / Req 11.1)", () => {
    const { engine, interaction, container } = setupHarness();
    const menuSpy = vi.fn();
    engine.eventBus.on("contextmenu:requested", menuSpy);

    // n1 is at (0,0)–(80,80); use empty canvas east of both nodes.
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 400, clientY: 300, button: 2 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 420, clientY: 310, button: 2 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 420, clientY: 310, button: 2 }));

    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 20,
      panY: 10,
      zoom: 1,
    });
    expect(menuSpy).not.toHaveBeenCalled();

    interaction.unmount();
    container.remove();
  });

  it("representative hover-connect still creates a connector (Req 11.2)", () => {
    const { engine, interaction, container } = setupHarness();
    // Establish hover on n1 (overlay reveal path), then drag east→west magnets.
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 40, clientY: 40 }));
    expect(engine.getHoveredNodeId()).toBe(asNodeId("n1"));

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 200, clientY: 40 }));

    const connectors = engine.documentStore.getDocument().connectors;
    expect(connectors).toHaveLength(1);
    expect(connectors[0]!.source).toEqual({ kind: "port" as const, nodeId: "n1", portId: "east" });
    expect(connectors[0]!.target).toEqual({ kind: "port" as const, nodeId: "n2", portId: "west" });

    interaction.unmount();
    container.remove();
  });
});
