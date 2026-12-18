// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DiagramEngine,
  InteractionController,
  ViewportController,
  DefaultHitTester,
  MARQUEE_SELECT_TOOL_ID,
  createNodeRecord,
  asDocumentId,
  asGroupId,
  asNodeId,
} from "../index";
import { createTestRectNodeType } from "../render/testRect";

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
  init: {
    clientX: number;
    clientY: number;
    button?: number;
    pointerId?: number;
    metaKey?: boolean;
    ctrlKey?: boolean;
  },
): PointerEvent {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
}

function setupMarquee() {
  const engine = new DiagramEngine();
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  engine.documentStore.replaceDocument({
    id: asDocumentId("d"),
    name: "t",
    version: 1,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    grid: { gridUnitPx: 16, snapEnabled: true },
    connectors: [],
    nodes: [
      createNodeRecord({
        id: asNodeId("n1"),
        type: "platform.testRect",
        bounds: { x: 20, y: 20, width: 60, height: 60 },
      }),
      createNodeRecord({
        id: asNodeId("n2"),
        type: "platform.testRect",
        bounds: { x: 140, y: 20, width: 60, height: 60 },
      }),
      createNodeRecord({
        id: asNodeId("n3"),
        type: "platform.testRect",
        bounds: { x: 300, y: 300, width: 40, height: 40 },
      }),
    ],
  });
  engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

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
  return { engine, container };
}

describe("MarqueeSelectTool", () => {
  it("is registered as a built-in auxiliary tool", () => {
    const engine = new DiagramEngine();
    expect(engine.pluginHost.toolRegistry.has(MARQUEE_SELECT_TOOL_ID)).toBe(true);
  });

  it("replaces selection when dragging a marquee over nodes", () => {
    const { engine, container } = setupMarquee();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 220,
        clientY: 100,
      }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 220, clientY: 100, button: 0 }));

    const ids = engine.getSelection().nodeIds.map(String).sort();
    expect(ids).toEqual(["n1", "n2"]);
    expect(engine.getMarqueeRect()).toBeNull();
  });

  it("merges selection when additive modifier is held", () => {
    const { engine, container } = setupMarquee();
    engine.setSelection({ nodeIds: [asNodeId("n3")], connectorIds: [], groupIds: [] });

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 0, clientY: 0, button: 0, metaKey: true }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 220,
        clientY: 100,
        metaKey: true,
      }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 220, clientY: 100, button: 0, metaKey: true }),
    );

    const ids = engine.getSelection().nodeIds.map(String).sort();
    expect(ids).toEqual(["n1", "n2", "n3"]);
  });

  it("merges selection when sticky multi-select is on without Cmd/Ctrl", () => {
    const { engine, container } = setupMarquee();
    engine.setSelection({ nodeIds: [asNodeId("n3")], connectorIds: [], groupIds: [] });
    engine.setStickyMultiSelect(true);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 220,
        clientY: 100,
      }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 220, clientY: 100, button: 0 }));

    const ids = engine.getSelection().nodeIds.map(String).sort();
    expect(ids).toEqual(["n1", "n2", "n3"]);
  });

  it("does not marquee-select on click without drag", () => {
    const { engine, container } = setupMarquee();
    engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

    // Click empty space far from selected-node handles (touch hit radius ≥ 24px).
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 250, clientY: 250, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 250, clientY: 250, button: 0 }));

    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
    expect(engine.getMarqueeRect()).toBeNull();
  });

  it("maps marquee leaf hits to top-layer group units", () => {
    const { engine, container } = setupMarquee();
    engine.documentStore.addGroup({
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    });

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 220,
        clientY: 100,
      }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 220, clientY: 100, button: 0 }));

    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g1")],
    });
  });
});
