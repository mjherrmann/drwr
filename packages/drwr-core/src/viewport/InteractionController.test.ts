// @vitest-environment jsdom
/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  createAddConnectorCommand,
  createNodeRecord,
  asConnectorId,
  asNodeId,
  LONG_PRESS_MS,
} from "../index";
import type { ToolRegistry } from "../plugins";
import type { RenderBackendKind } from "../types";
import { InteractionController } from "./InteractionController";
import { ViewportController } from "./ViewportController";
import { DefaultHitTester } from "./hitTest/HitTester";
import { createTestRectNodeType } from "../render/testRect";

{
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.pointerType = params.pointerType ?? "";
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
    buttons?: number;
    pointerId?: number;
    pointerType?: string;
    timeStamp?: number;
  },
): PointerEvent {
  // cancelable: true matches real browser pointerdown (preventDefault sets
  // defaultPrevented). Non-cancelable events hide the long-press/aux-dispatch bug.
  const button = init.button ?? 0;
  const isUp = type === "pointerup" || type === "pointercancel";
  const buttons =
    init.buttons ??
    (isUp ? 0 : button === 2 ? 2 : button === 1 ? 4 : button === 0 ? 1 : 0);
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    ...init,
    button,
    buttons,
  });
}

function contextMenuEvent(clientX: number, clientY: number): MouseEvent {
  return new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
  });
}

function clickEvent(
  clientX: number,
  clientY: number,
  detail: number,
): MouseEvent {
  return new MouseEvent("click", {
    bubbles: true,
    button: 0,
    detail,
    clientX,
    clientY,
  });
}

function doubleClickEvent(
  clientX: number,
  clientY: number,
  init: { altKey?: boolean } = {},
): MouseEvent {
  return new MouseEvent("dblclick", {
    bubbles: true,
    button: 0,
    clientX,
    clientY,
    altKey: init.altKey ?? false,
  });
}

interface InteractionHarness {
  engine: DiagramEngine;
  interaction: InteractionController;
  container: HTMLDivElement;
  setPointerCapture: ReturnType<typeof vi.fn>;
}

function createInteractionHarness(options?: {
  withConnector?: boolean;
  backend?: RenderBackendKind;
}): InteractionHarness {
  const engine = new DiagramEngine();
  engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: "platform.testRect",
      bounds: { x: 10, y: 10, width: 100, height: 80 },
    }),
  );
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n2"),
      type: "platform.testRect",
      bounds: { x: 200, y: 10, width: 100, height: 80 },
    }),
  );

  if (options?.withConnector) {
    engine.pluginHost.connectorRegistry.register({
      typeId: "test.line",
      computePath: (ctx) => ({
        kind: "polyline" as const,
        svgPath: `M ${ctx.sourcePoint.x} ${ctx.sourcePoint.y} L ${ctx.targetPoint.x} ${ctx.targetPoint.y}`,
        points: [ctx.sourcePoint, ctx.targetPoint],
      }),
      renderers: {
        svg: { drawPath: () => {} },
        canvas2d: { drawPath: () => {} },
        json: { serialize: () => ({}), deserialize: () => ({}) },
      },
    });
    engine.execute(
      createAddConnectorCommand({
        id: asConnectorId("c1"),
        type: "test.line",
        source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" },
        target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "W" },
        routing: "straight",
        waypoints: [],
        zIndex: 0,
        style: {
          stroke: "#000",
          strokeWidth: 2,
          strokeDasharray: "solid",
          opacity: 1,
        },
      }),
    );
  }

  if (options?.backend !== undefined) {
    engine.setRenderBackendKind(options.backend);
  }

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
  Object.defineProperty(container, "clientWidth", { value: 800 });
  Object.defineProperty(container, "clientHeight", { value: 600 });
  container.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;
  const setPointerCapture = vi.fn();
  container.setPointerCapture = setPointerCapture;
  container.releasePointerCapture = vi.fn();
  interaction.mount(container);

  return { engine, interaction, container, setPointerCapture };
}

function disposeHarness(harness: InteractionHarness): void {
  harness.interaction.unmount();
  harness.container.remove();
}

interface InteractionOutcome {
  selection: ReturnType<DiagramEngine["getSelection"]>;
  viewport: ReturnType<DiagramEngine["documentStore"]["getDocument"]>["viewport"];
  menuPayloads: unknown[];
}

function runRightPressOnNode(harness: InteractionHarness): InteractionOutcome {
  const menuPayloads: unknown[] = [];
  const handler = (payload: unknown): void => {
    menuPayloads.push(payload);
  };
  harness.engine.eventBus.on("contextmenu:requested", handler);

  const initialViewport = { ...harness.engine.documentStore.getDocument().viewport };
  harness.container.dispatchEvent(
    pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
  );

  const outcome: InteractionOutcome = {
    selection: harness.engine.getSelection(),
    viewport: harness.engine.documentStore.getDocument().viewport,
    menuPayloads: [...menuPayloads],
  };

  harness.engine.eventBus.off("contextmenu:requested", handler);
  void initialViewport;
  return outcome;
}

function runEmptyRightDrag(harness: InteractionHarness): InteractionOutcome {
  const menuPayloads: unknown[] = [];
  const handler = (payload: unknown): void => {
    menuPayloads.push(payload);
  };
  harness.engine.eventBus.on("contextmenu:requested", handler);

  harness.container.dispatchEvent(
    pointerEvent("pointerdown", { clientX: 5, clientY: 5, button: 2 }),
  );
  harness.container.dispatchEvent(
    pointerEvent("pointermove", { clientX: 25, clientY: 15, button: 2 }),
  );
  harness.container.dispatchEvent(
    pointerEvent("pointerup", { clientX: 25, clientY: 15, button: 2 }),
  );

  const outcome: InteractionOutcome = {
    selection: harness.engine.getSelection(),
    viewport: harness.engine.documentStore.getDocument().viewport,
    menuPayloads: [...menuPayloads],
  };

  harness.engine.eventBus.off("contextmenu:requested", handler);
  return outcome;
}

function runContextMenuOnNode(harness: InteractionHarness, clientX: number, clientY: number) {
  const menuPayloads: unknown[] = [];
  const handler = (payload: unknown): void => {
    menuPayloads.push(payload);
  };
  harness.engine.eventBus.on("contextmenu:requested", handler);

  const event = contextMenuEvent(clientX, clientY);
  const preventSpy = vi.spyOn(event, "preventDefault");
  harness.container.dispatchEvent(event);

  const outcome = {
    menuPayloads: [...menuPayloads],
    preventDefaultCalled: preventSpy.mock.calls.length > 0,
    selection: harness.engine.getSelection(),
  };

  harness.engine.eventBus.off("contextmenu:requested", handler);
  return outcome;
}

describe("InteractionController", () => {
  it("select tool updates selection on click", () => {
    const engine = new DiagramEngine();
    engine.pluginHost.nodeRegistry.register(createTestRectNodeType());
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "platform.testRect",
        bounds: { x: 10, y: 10, width: 100, height: 80 },
      }),
    );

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
    Object.defineProperty(container, "clientWidth", { value: 800 });
    Object.defineProperty(container, "clientHeight", { value: 600 });
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;

    interaction.mount(container);

    const down = pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 0 });
    container.dispatchEvent(down);

    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);

    interaction.unmount();
    container.remove();
  });

  it("ignores missing tools without throwing", () => {
    const engine = new DiagramEngine();
    const viewportController = new ViewportController(engine);
    const hitTester = new DefaultHitTester(
      engine.pluginHost.nodeRegistry,
      engine.pluginHost.connectorRegistry,
    );
    const toolRegistry: ToolRegistry = {
      getActiveToolId: () => "missing",
      get: () => undefined,
      register: () => {},
      has: () => false,
      setActiveToolId: () => {},
      registerSelectionTool: () => {},
      getSelectionTool: () => undefined,
      hasSelectionTool: () => false,
      listSelectionTools: () => [],
      listDefaultTools: () => [],
    };
    const interaction = new InteractionController(
      engine,
      viewportController,
      hitTester,
      toolRegistry,
    );

    const container = document.createElement("div");
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    interaction.mount(container);

    expect(() => {
      container.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, button: 0 }));
    }).not.toThrow();

    interaction.unmount();
  });

  it("right-button drag pans the viewport", () => {
    const engine = new DiagramEngine();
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
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    container.setPointerCapture = vi.fn();
    container.releasePointerCapture = vi.fn();
    interaction.mount(container);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, button: 2 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 10, button: 2 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 10, button: 2 }));

    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 20,
      panY: 10,
      zoom: 1,
    });
    interaction.unmount();
  });
});

describe("InteractionController — right-click and contextmenu (Task 2.3)", () => {
  it("right-press on node selects it without starting pan", () => {
    const harness = createInteractionHarness();
    const initialViewport = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );

    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    expect(harness.engine.documentStore.getDocument().viewport).toEqual(initialViewport);
    expect(harness.setPointerCapture).not.toHaveBeenCalled();
    expect(harness.container.dataset.pan).toBeUndefined();
    disposeHarness(harness);
  });

  it("right-drag from empty space pans without contextmenu:requested", () => {
    const harness = createInteractionHarness();
    const menuSpy = vi.fn();
    harness.engine.eventBus.on("contextmenu:requested", menuSpy);

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 5, clientY: 5, button: 2 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 25, clientY: 15, button: 2 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 25, clientY: 15, button: 2 }),
    );

    expect(harness.engine.documentStore.getDocument().viewport).toEqual({
      panX: 20,
      panY: 10,
      zoom: 1,
    });
    expect(menuSpy).not.toHaveBeenCalled();
    disposeHarness(harness);
  });

  it("right-drag over a node does not pan and still opens context menu", () => {
    const harness = createInteractionHarness();
    const menuSpy = vi.fn();
    harness.engine.eventBus.on("contextmenu:requested", menuSpy);
    const initialViewport = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 80, clientY: 60, button: 2 }),
    );
    harness.container.dispatchEvent(contextMenuEvent(80, 60));
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 80, clientY: 60, button: 2 }),
    );

    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    expect(harness.engine.documentStore.getDocument().viewport).toEqual(initialViewport);
    expect(harness.container.dataset.pan).toBeUndefined();
    expect(menuSpy).toHaveBeenCalledTimes(1);
    expect(menuSpy).toHaveBeenCalledWith({
      kind: "node",
      nodeId: asNodeId("n1"),
      clientX: 80,
      clientY: 60,
    });
    disposeHarness(harness);
  });

  it("contextmenu on node emits immediately without waiting for pointerup", () => {
    const harness = createInteractionHarness();
    const menuSpy = vi.fn();
    harness.engine.eventBus.on("contextmenu:requested", menuSpy);

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );
    harness.container.dispatchEvent(contextMenuEvent(60, 50));
    expect(menuSpy).toHaveBeenCalledTimes(1);
    expect(menuSpy).toHaveBeenCalledWith({
      kind: "node",
      nodeId: asNodeId("n1"),
      clientX: 60,
      clientY: 50,
    });

    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 60, clientY: 50, button: 2 }),
    );
    expect(menuSpy).toHaveBeenCalledTimes(1);
    disposeHarness(harness);
  });

  it("contextmenu on node emits with correct payload", () => {
    const harness = createInteractionHarness();
    const result = runContextMenuOnNode(harness, 60, 50);

    expect(result.menuPayloads).toEqual([
      { kind: "node", nodeId: asNodeId("n1"), clientX: 60, clientY: 50 },
    ]);
    expect(result.preventDefaultCalled).toBe(true);
    disposeHarness(harness);
  });

  it("contextmenu on empty space does not emit", () => {
    const harness = createInteractionHarness();
    const result = runContextMenuOnNode(harness, 5, 5);

    expect(result.menuPayloads).toHaveLength(0);
    expect(result.preventDefaultCalled).toBe(true);
    disposeHarness(harness);
  });

  it("contextmenu on connector emits with correct payload", () => {
    const harness = createInteractionHarness({ withConnector: true });
    const result = runContextMenuOnNode(harness, 150, 50);

    expect(result.menuPayloads).toEqual([
      { kind: "connector", connectorId: asConnectorId("c1"), clientX: 150, clientY: 50 },
    ]);
    expect(result.preventDefaultCalled).toBe(true);
    disposeHarness(harness);
  });

  it("right-drag over supportsContextMenu:false node pans without menu", () => {
    const harness = createInteractionHarness();
    const menuSpy = vi.fn();
    harness.engine.eventBus.on("contextmenu:requested", menuSpy);

    // Frames opt out via this flag; use a dedicated type so registry stays unique.
    const noMenuType = {
      ...createTestRectNodeType(),
      typeId: "platform.testRect.noMenu",
      supportsContextMenu: false as const,
    };
    harness.engine.pluginHost.nodeRegistry.register(noMenuType);
    harness.engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("frame-like"),
        type: "platform.testRect.noMenu",
        bounds: { x: 300, y: 300, width: 100, height: 80 },
      }),
    );

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 340, clientY: 340, button: 2 }),
    );
    expect(harness.container.dataset.pan).toBe("active");
    expect(harness.engine.getSelection().nodeIds).toEqual([]);

    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 360, clientY: 350, button: 2 }),
    );
    harness.container.dispatchEvent(contextMenuEvent(360, 350));
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 360, clientY: 350, button: 2 }),
    );

    expect(harness.engine.documentStore.getDocument().viewport).toEqual({
      panX: 20,
      panY: 10,
      zoom: 1,
    });
    expect(menuSpy).not.toHaveBeenCalled();
    disposeHarness(harness);
  });
});

describe("Property 1: Target-only right-button pan gating (Task 2.4)", () => {
  it("right pointerdown on node selects without pan; empty starts pan", () => {
    const onNode = createInteractionHarness();
    const empty = createInteractionHarness();

    onNode.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );
    empty.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 5, clientY: 5, button: 2 }),
    );

    expect(onNode.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    expect(onNode.setPointerCapture).not.toHaveBeenCalled();
    expect(empty.setPointerCapture).not.toHaveBeenCalled();
    expect(onNode.container.dataset.pan).toBeUndefined();
    expect(empty.container.dataset.pan).toBe("active");

    disposeHarness(onNode);
    disposeHarness(empty);
  });
});

describe("Property 2: Empty-space right-drag pans without menu (Task 2.5)", () => {
  it("right-drag from empty space changes viewport and emits no menu event", () => {
    const harness = createInteractionHarness();
    const outcome = runEmptyRightDrag(harness);

    expect(outcome.viewport.panX).toBe(20);
    expect(outcome.viewport.panY).toBe(10);
    expect(outcome.menuPayloads).toHaveLength(0);
    disposeHarness(harness);
  });
});

describe("Property 3: Context menu event contract (Task 2.6)", () => {
  it("node contextmenu emits exactly once with matching coords; non-node does not", () => {
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 90 }), fc.integer({ min: 20, max: 70 }), (cx, cy) => {
        const onNode = createInteractionHarness();
        const onEmpty = createInteractionHarness();

        const nodeResult = runContextMenuOnNode(onNode, cx, cy);
        const emptyResult = runContextMenuOnNode(onEmpty, 5, 5);

        expect(nodeResult.menuPayloads).toHaveLength(1);
        expect(nodeResult.menuPayloads[0]).toEqual({
          kind: "node",
          nodeId: asNodeId("n1"),
          clientX: cx,
          clientY: cy,
        });
        expect(emptyResult.menuPayloads).toHaveLength(0);

        disposeHarness(onNode);
        disposeHarness(onEmpty);
      }),
      { numRuns: 20 },
    );
  });
});

describe("Property 4: Selection precedes menu (Task 2.7)", () => {
  it("selection matches payload nodeId at emit time after right-press", () => {
    const harness = createInteractionHarness();
    let selectionAtEmit: ReturnType<DiagramEngine["getSelection"]> | null = null;

    harness.engine.eventBus.on("contextmenu:requested", (payload) => {
      selectionAtEmit = harness.engine.getSelection();
      if (payload.kind !== "node") throw new Error("Expected node context menu");
      expect(selectionAtEmit).toEqual({
        nodeIds: [payload.nodeId],
        connectorIds: [],
        groupIds: [],
      });
    });

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );
    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    harness.container.dispatchEvent(contextMenuEvent(60, 50));
    expect(selectionAtEmit).not.toBeNull();
    disposeHarness(harness);
  });
});

describe("Property 5: contextmenu always prevented (Task 2.8)", () => {
  it("every contextmenu on the diagram container calls preventDefault", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 300 }), (cx, cy) => {
        const harness = createInteractionHarness();
        const event = contextMenuEvent(cx, cy);
        const preventSpy = vi.spyOn(event, "preventDefault");
        harness.container.dispatchEvent(event);
        expect(preventSpy).toHaveBeenCalled();
        disposeHarness(harness);
      }),
      { numRuns: 20 },
    );
  });
});

describe("Property 12: Cross-surface parity (Task 2.9)", () => {
  it("svg and canvas2d backends yield identical pan gating and menu behavior", () => {
    const svgHarness = createInteractionHarness({ backend: "svg" });
    const canvasHarness = createInteractionHarness({ backend: "canvas2d" });
    const svgNodePress = runRightPressOnNode(svgHarness);
    const canvasNodePress = runRightPressOnNode(canvasHarness);
    expect(canvasNodePress).toEqual(svgNodePress);
    disposeHarness(svgHarness);
    disposeHarness(canvasHarness);

    const svgDragHarness = createInteractionHarness({ backend: "svg" });
    const canvasDragHarness = createInteractionHarness({ backend: "canvas2d" });
    const svgEmptyDrag = runEmptyRightDrag(svgDragHarness);
    const canvasEmptyDrag = runEmptyRightDrag(canvasDragHarness);
    expect(canvasEmptyDrag.viewport).toEqual(svgEmptyDrag.viewport);
    expect(canvasEmptyDrag.menuPayloads).toEqual(svgEmptyDrag.menuPayloads);
    disposeHarness(svgDragHarness);
    disposeHarness(canvasDragHarness);

    const svgMenuHarness = createInteractionHarness({ backend: "svg" });
    const canvasMenuHarness = createInteractionHarness({ backend: "canvas2d" });
    const svgMenu = runContextMenuOnNode(svgMenuHarness, 60, 50);
    const canvasMenu = runContextMenuOnNode(canvasMenuHarness, 60, 50);
    expect(canvasMenu.menuPayloads).toEqual(svgMenu.menuPayloads);
    disposeHarness(svgMenuHarness);
    disposeHarness(canvasMenuHarness);
  });
});

describe("double-click label edit routing", () => {
  it("double-click node selects it and emits label:editRequested", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(doubleClickEvent(60, 50));

    expect(harness.engine.getSelection()).toEqual({
      nodeIds: [asNodeId("n1")],
      connectorIds: [], groupIds: []
    });
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      target: { kind: "node", nodeId: asNodeId("n1") },
    });
    disposeHarness(harness);
  });

  it("double-click connector emits label:editRequested without altKey", () => {
    const harness = createInteractionHarness({ withConnector: true });
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    // Connector runs roughly from (110,50) to (200,50) between n1 and n2.
    harness.container.dispatchEvent(doubleClickEvent(155, 50));

    expect(harness.engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [asConnectorId("c1")], groupIds: []
    });
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      target: { kind: "connector", connectorId: asConnectorId("c1") },
    });
    disposeHarness(harness);
  });

  it("double-click empty space emits nothing", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(doubleClickEvent(5, 5));
    expect(payloads).toHaveLength(0);
    disposeHarness(harness);
  });

  it("click with detail=2 opens label editor when dblclick is absent", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(clickEvent(60, 50, 2));

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      target: { kind: "node", nodeId: asNodeId("n1") },
    });
    disposeHarness(harness);
  });

  it("two quick pointer-ups open label editor without dblclick", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    const base = { clientX: 60, clientY: 50, button: 0 };
    harness.container.dispatchEvent(pointerEvent("pointerdown", base));
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { ...base, timeStamp: 100 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { ...base, timeStamp: 150 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { ...base, timeStamp: 200 }),
    );

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      target: { kind: "node", nodeId: asNodeId("n1") },
    });
    disposeHarness(harness);
  });

  it("node hit takes precedence over connector underneath", () => {
    const harness = createInteractionHarness({ withConnector: true });
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(doubleClickEvent(60, 50));
    expect(payloads[0]).toMatchObject({
      target: { kind: "node", nodeId: asNodeId("n1") },
    });
    disposeHarness(harness);
  });

  it("double-click code-block emits code-block:editRequested not label:editRequested", () => {
    const harness = createInteractionHarness();
    const rectType = createTestRectNodeType();
    harness.engine.pluginHost.nodeRegistry.register({
      ...rectType,
      typeId: "code-block",
      createDefault: (partial) =>
        createNodeRecord({
          id: partial?.id ?? asNodeId("code-placeholder"),
          type: "code-block",
          bounds: partial?.bounds ?? { x: 0, y: 0, width: 100, height: 80 },
        }),
    });
    harness.engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("cb1"),
        type: "code-block",
        bounds: { x: 300, y: 10, width: 100, height: 80 },
      }),
    );

    const labelPayloads: unknown[] = [];
    const codePayloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => labelPayloads.push(payload));
    harness.engine.eventBus.on("code-block:editRequested", (payload) => codePayloads.push(payload));

    harness.container.dispatchEvent(doubleClickEvent(350, 50));

    expect(labelPayloads).toHaveLength(0);
    expect(codePayloads).toHaveLength(1);
    expect(codePayloads[0]).toMatchObject({
      nodeId: asNodeId("cb1"),
      worldBounds: { x: 300, y: 10, width: 100, height: 80 },
    });
    expect(harness.engine.getSelection()).toEqual({
      nodeIds: [asNodeId("cb1")],
      connectorIds: [], groupIds: []
    });
    disposeHarness(harness);
  });

  it("double-click scaled code-block emits visual AABB as worldBounds", () => {
    const harness = createInteractionHarness();
    const rectType = createTestRectNodeType();
    harness.engine.pluginHost.nodeRegistry.register({
      ...rectType,
      typeId: "code-block",
      createDefault: (partial) =>
        createNodeRecord({
          id: partial?.id ?? asNodeId("code-placeholder"),
          type: "code-block",
          bounds: partial?.bounds ?? { x: 0, y: 0, width: 100, height: 80 },
        }),
    });
    harness.engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("cb2"),
        type: "code-block",
        bounds: { x: 100, y: 100, width: 100, height: 80 },
        scaleX: 2,
        scaleY: 2,
      }),
    );

    const codePayloads: Array<{ worldBounds: { x: number; y: number; width: number; height: number } }> =
      [];
    harness.engine.eventBus.on("code-block:editRequested", (payload) => codePayloads.push(payload));

    // Visual center of 2× scaled 100×80 at (100,100) is still (150, 140).
    harness.container.dispatchEvent(doubleClickEvent(150, 140));

    expect(codePayloads).toHaveLength(1);
    expect(codePayloads[0]!.worldBounds).toEqual({
      x: 50,
      y: 60,
      width: 200,
      height: 160,
    });
    disposeHarness(harness);
  });

  it("double-click image emits image:selectRequested not label:editRequested", () => {
    const harness = createInteractionHarness();
    const rectType = createTestRectNodeType();
    harness.engine.pluginHost.nodeRegistry.register({
      ...rectType,
      typeId: "image",
      createDefault: (partial) =>
        createNodeRecord({
          id: partial?.id ?? asNodeId("image-placeholder"),
          type: "image",
          bounds: partial?.bounds ?? { x: 0, y: 0, width: 80, height: 80 },
        }),
    });
    harness.engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("img1"),
        type: "image",
        bounds: { x: 300, y: 10, width: 80, height: 80 },
      }),
    );

    const labelPayloads: unknown[] = [];
    const imagePayloads: unknown[] = [];
    harness.engine.eventBus.on("label:editRequested", (payload) => labelPayloads.push(payload));
    harness.engine.eventBus.on("image:selectRequested", (payload) => imagePayloads.push(payload));

    harness.container.dispatchEvent(doubleClickEvent(340, 50));

    expect(labelPayloads).toHaveLength(0);
    expect(imagePayloads).toHaveLength(1);
    expect(imagePayloads[0]).toMatchObject({
      nodeId: asNodeId("img1"),
    });
    expect(harness.engine.getSelection()).toEqual({
      nodeIds: [asNodeId("img1")],
      connectorIds: [], groupIds: []
    });
    disposeHarness(harness);
  });
});

describe("InteractionController node hover", () => {
  it("emits node:hover on pointer enter and leave", () => {
    const harness = createInteractionHarness();
    const payloads: Array<{ nodeId: string | null }> = [];
    harness.engine.eventBus.on("node:hover", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 50 }));
    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: -20, clientY: -20 }));

    expect(payloads).toEqual([
      { nodeId: asNodeId("n1") },
      { nodeId: null },
    ]);
    expect(harness.engine.getHoveredNodeId()).toBeNull();
    disposeHarness(harness);
  });

  it("does not emit duplicate node:hover on unchanged hover", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("node:hover", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 50 }));
    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: 62, clientY: 52 }));

    expect(payloads).toHaveLength(1);
    disposeHarness(harness);
  });

  it("suppresses hover updates during right-button pan", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("node:hover", (payload) => payloads.push(payload));

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 5, clientY: 5, button: 2 }),
    );
    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 50 }));

    expect(payloads).toHaveLength(0);
    disposeHarness(harness);
  });

  it("keeps hover when pointer is on a port affordance outside the node body", () => {
    const harness = createInteractionHarness();
    const payloads: Array<{ nodeId: string | null }> = [];
    harness.engine.eventBus.on("node:hover", (payload) => payloads.push(payload));

    // East port of test rect is at (110, 50); start-arrow tip is ~24px outward.
    harness.container.dispatchEvent(pointerEvent("pointermove", { clientX: 134, clientY: 50 }));

    expect(payloads).toEqual([{ nodeId: asNodeId("n1") }]);
    expect(harness.engine.getHoveredNodeId()).toBe(asNodeId("n1"));
    disposeHarness(harness);
  });
});

describe("Property 1: Double-click opens editor for hit target", () => {
  it("emit payload target matches hit and selection is updated first", () => {
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 90 }), fc.integer({ min: 20, max: 70 }), (cx, cy) => {
        const harness = createInteractionHarness();
        let selectionAtEmit: ReturnType<DiagramEngine["getSelection"]> | null = null;
        harness.engine.eventBus.on("label:editRequested", (payload) => {
          selectionAtEmit = harness.engine.getSelection();
          expect(payload.target).toEqual({ kind: "node", nodeId: asNodeId("n1") });
        });
        harness.container.dispatchEvent(doubleClickEvent(cx, cy));
        expect(selectionAtEmit).toEqual({
          nodeIds: [asNodeId("n1")],
          connectorIds: [], groupIds: []
        });
        disposeHarness(harness);
      }),
      { numRuns: 10 },
    );
  });
});

describe("InteractionController — multi-touch viewport (Task 3.3)", () => {
  it("two-finger moves pan and pinch the viewport", () => {
    const harness = createInteractionHarness();
    const before = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 100,
        clientY: 100,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 200,
        clientY: 100,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );
    // Translate both fingers so midpoint moves and distance grows past pinch deadzone.
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 150,
        clientY: 180,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 350,
        clientY: 180,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );

    const after = harness.engine.documentStore.getDocument().viewport;
    expect(after.panX !== before.panX || after.panY !== before.panY).toBe(true);
    expect(after.zoom).toBeGreaterThan(before.zoom);
    disposeHarness(harness);
  });

  it("two-finger translate pans without zooming when distance is stable", () => {
    const harness = createInteractionHarness();
    const before = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 100,
        clientY: 100,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 200,
        clientY: 100,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );
    // Same inter-finger distance (100px), midpoint moves down 40px.
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 100,
        clientY: 140,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 200,
        clientY: 140,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );

    const after = harness.engine.documentStore.getDocument().viewport;
    expect(after.panY).not.toBe(before.panY);
    expect(after.zoom).toBe(before.zoom);
    disposeHarness(harness);
  });

  it("one-finger touch still selects a node (Property 1)", () => {
    const harness = createInteractionHarness();
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 60,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    disposeHarness(harness);
  });

  it("one-finger touch drag moves a node despite early touch preventDefault", () => {
    const harness = createInteractionHarness();
    harness.engine.updateGrid({
      gridUnitPx: harness.engine.documentStore.getDocument().grid.gridUnitPx,
      snapEnabled: false,
    });
    const origin = harness.engine.documentStore
      .getDocument()
      .nodes.find((n) => n.id === asNodeId("n1"))!.bounds;

    const down = pointerEvent("pointerdown", {
      clientX: 60,
      clientY: 50,
      button: 0,
      pointerId: 1,
      pointerType: "touch",
    });
    const preventSpy = vi.spyOn(down, "preventDefault");
    harness.container.dispatchEvent(down);
    expect(preventSpy).toHaveBeenCalled();

    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 90,
        clientY: 80,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerup", {
        clientX: 90,
        clientY: 80,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );

    const after = harness.engine.documentStore
      .getDocument()
      .nodes.find((n) => n.id === asNodeId("n1"))!.bounds;
    expect(after.x).toBe(origin.x + 30);
    expect(after.y).toBe(origin.y + 30);
    disposeHarness(harness);
  });

  it("pointercancel ends multi-touch without further pan", () => {
    const harness = createInteractionHarness();
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 100,
        clientY: 100,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 200,
        clientY: 100,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 120,
        clientY: 120,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    const afterPan = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointercancel", {
        clientX: 120,
        clientY: 120,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointercancel", {
        clientX: 200,
        clientY: 100,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );
    // Residual finger moves must not continue multi-touch pan.
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 300,
        clientY: 300,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );
    const afterCancel = harness.engine.documentStore.getDocument().viewport;
    expect(afterCancel.panX).toBe(afterPan.panX);
    expect(afterCancel.panY).toBe(afterPan.panY);
    disposeHarness(harness);
  });

  it("second finger cancels an in-progress tool gesture without corrupt commit", () => {
    const harness = createInteractionHarness();
    harness.engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const cancelSpy = vi.spyOn(harness.engine, "cancelGesture");
    const historyBefore = harness.engine.commandHistory.pastCount;
    const origin = harness.engine.documentStore
      .getDocument()
      .nodes.find((n) => n.id === asNodeId("n1"))!.bounds;

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 60,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    // Start a move past the drag threshold so a gesture session is active.
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 80,
        clientY: 70,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    expect(harness.engine.gestureSession.isActive()).toBe(true);

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 200,
        clientY: 100,
        button: 0,
        pointerId: 2,
        pointerType: "touch",
      }),
    );

    expect(cancelSpy).toHaveBeenCalled();
    expect(harness.engine.gestureSession.isActive()).toBe(false);
    expect(harness.engine.commandHistory.pastCount).toBe(historyBefore);
    const after = harness.engine.documentStore
      .getDocument()
      .nodes.find((n) => n.id === asNodeId("n1"))!.bounds;
    // Cancel restores preview; no committed move remains.
    expect(after.x).toBe(origin.x);
    expect(after.y).toBe(origin.y);
    disposeHarness(harness);
  });
});

describe("InteractionController — Space+drag pan (Task 4.2)", () => {
  it("Space+primary drag pans and does not change selection", () => {
    const harness = createInteractionHarness();
    const before = { ...harness.engine.documentStore.getDocument().viewport };
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
    expect(harness.container.dataset.pan).toBe("armed");

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 0 }),
    );
    expect(harness.container.dataset.pan).toBe("active");
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 90, clientY: 80, button: 0 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 90, clientY: 80, button: 0 }),
    );

    const after = harness.engine.documentStore.getDocument().viewport;
    expect(after.panX - before.panX).toBe(30);
    expect(after.panY - before.panY).toBe(30);
    expect(harness.engine.getSelection().nodeIds).toEqual([]);
    expect(harness.container.dataset.pan).toBe("armed");
    window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space", bubbles: true }));
    expect(harness.container.dataset.pan).toBeUndefined();
    disposeHarness(harness);
  });

  it("mouse right-button release via buttons=0 ends empty-space pan when pointerup is missing", () => {
    const harness = createInteractionHarness();
    const menuSpy = vi.fn();
    harness.engine.eventBus.on("contextmenu:requested", menuSpy);

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 5,
        clientY: 5,
        button: 2,
        pointerType: "mouse",
      }),
    );
    expect(harness.container.dataset.pan).toBe("active");
    harness.container.dispatchEvent(contextMenuEvent(5, 5));
    // macOS: no pointerup after contextmenu; the next move reports buttons cleared.
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 6,
        clientY: 5,
        button: 2,
        buttons: 0,
        pointerType: "mouse",
      }),
    );

    expect(menuSpy).not.toHaveBeenCalled();
    expect(harness.container.dataset.pan).toBeUndefined();
    disposeHarness(harness);
  });

  it("without Space, primary click still selects", () => {
    const harness = createInteractionHarness();
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 0 }),
    );
    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    disposeHarness(harness);
  });

  it("right-button pan still works when Space is not involved (Property 6)", () => {
    const harness = createInteractionHarness();
    const before = { ...harness.engine.documentStore.getDocument().viewport };
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 5, clientY: 5, button: 2 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 25, clientY: 15, button: 2 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 25, clientY: 15, button: 2 }),
    );
    const after = harness.engine.documentStore.getDocument().viewport;
    expect(after.panX).not.toBe(before.panX);
    expect(after.panY).not.toBe(before.panY);
    disposeHarness(harness);
  });

  it("Space press mid-tool does not convert the drag to pan", () => {
    const harness = createInteractionHarness();
    harness.engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    const before = { ...harness.engine.documentStore.getDocument().viewport };

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 0 }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 70, clientY: 60, button: 0 }),
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
    harness.container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 100, clientY: 90, button: 0 }),
    );

    const after = harness.engine.documentStore.getDocument().viewport;
    // Viewport must not receive Space pan deltas while the tool gesture owns the pointer.
    expect(after.panX).toBe(before.panX);
    expect(after.panY).toBe(before.panY);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space", bubbles: true }));
    disposeHarness(harness);
  });
});

describe("InteractionController — long-press context menu (Task 5.2)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires contextmenu:requested after Long_Press_Ms on a node", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("contextmenu:requested", (p) => payloads.push(p));

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 60,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    expect(payloads).toHaveLength(0);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(payloads).toEqual([
      { kind: "node", nodeId: asNodeId("n1"), clientX: 60, clientY: 50 },
    ]);
    expect(harness.engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
    disposeHarness(harness);
  });

  it("cancels when the pointer moves beyond the threshold", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("contextmenu:requested", (p) => payloads.push(p));

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 60,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    harness.container.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 75,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(payloads).toHaveLength(0);
    disposeHarness(harness);
  });

  it("does not emit on empty-space long-press", () => {
    const harness = createInteractionHarness();
    const payloads: unknown[] = [];
    harness.engine.eventBus.on("contextmenu:requested", (p) => payloads.push(p));

    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 5,
        clientY: 5,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(payloads).toHaveLength(0);
    disposeHarness(harness);
  });

  it("payload matches the right-click path for the same node (Property 4)", () => {
    const harness = createInteractionHarness();
    const touchPayloads: unknown[] = [];
    harness.engine.eventBus.on("contextmenu:requested", (p) => touchPayloads.push(p));
    harness.container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 60,
        clientY: 50,
        button: 0,
        pointerId: 1,
        pointerType: "touch",
      }),
    );
    vi.advanceTimersByTime(LONG_PRESS_MS);
    disposeHarness(harness);

    const harness2 = createInteractionHarness();
    const rightPayloads: unknown[] = [];
    harness2.engine.eventBus.on("contextmenu:requested", (p) => rightPayloads.push(p));
    harness2.container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 60, clientY: 50, button: 2 }),
    );
    harness2.container.dispatchEvent(contextMenuEvent(60, 50));
    harness2.container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 60, clientY: 50, button: 2 }),
    );

    expect(touchPayloads[0]).toEqual(rightPayloads[0]);
    disposeHarness(harness2);
  });
});
