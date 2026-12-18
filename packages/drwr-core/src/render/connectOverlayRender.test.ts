// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { asNodeId } from "../types";
import type { ConnectPreviewState } from "../events/eventMap";
import type { ConnectOverlayRenderer } from "../plugins";
import { Canvas2dSurface } from "./Canvas2dSurface";
import { SvgSurface } from "./SvgSurface";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";
import type { SceneRenderContext } from "./types";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";

function mockConnectOverlay(): ConnectOverlayRenderer & {
  svgCalls: number;
  canvasCalls: number;
} {
  const overlay: ConnectOverlayRenderer & { svgCalls: number; canvasCalls: number } = {
    svgCalls: 0,
    canvasCalls: 0,
    renderSvg: vi.fn(() => {
      overlay.svgCalls += 1;
    }),
    renderCanvas2d: vi.fn(() => {
      overlay.canvasCalls += 1;
    }),
  };
  return overlay;
}

function baseScene(): SceneRenderContext {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 0, y: 0, width: 80, height: 60 },
    }),
  );
  return {
    document: store.getDocument(),
    nodeRegistry,
    connectorRegistry,
  };
}

function sceneWithConnectOverlay(
  overlay: ConnectOverlayRenderer,
  options: {
    hoveredNodeId?: string | null;
    connectPreview?: SceneRenderContext["connectPreview"];
    selection?: SceneRenderContext["selection"];
  } = {},
): SceneRenderContext {
  return {
    ...baseScene(),
    connectOverlays: [overlay],
    hoveredNodeId:
      options.hoveredNodeId === undefined ? null : (options.hoveredNodeId as ReturnType<typeof asNodeId> | null),
    ...(options.selection === undefined ? {} : { selection: options.selection }),
    connectPreview: options.connectPreview ?? null,
    activeToolId: "select",
  };
}

type Call = { op: string; args: readonly unknown[] };

function mockContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const record =
    (op: string) =>
    (...args: unknown[]): void => {
      calls.push({ op, args });
    };
  const ctx = {
    setTransform: record("setTransform"),
    clearRect: record("clearRect"),
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    setLineDash: record("setLineDash"),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function draggingPreviewFixture(): ConnectPreviewState {
  const source = { kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" };
  const sourcePosition = { x: 80, y: 30 };
  const pointerWorld = { x: 120, y: 30 };
  return {
    phase: "dragging",
    source,
    sourcePosition,
    pointerWorld,
    nearestTarget: null,
    previewKind: "create",
    excludeEndpoints: [source],
    routing: "bezier",
    waypoints: [],
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
    arrowStart: "none",
    arrowEnd: "triangle",
    connectorSource: source,
    connectorTarget: source,
    previewSourcePoint: sourcePosition,
    previewTargetPoint: pointerWorld,
  };
}

describe("Connect overlay render gating — SvgSurface", () => {
  it("invokes overlay when hoveredNodeId is set, single selection, or preview is dragging", () => {
    const overlay = mockConnectOverlay();
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);

    surface.renderScene(sceneWithConnectOverlay(overlay));
    expect(overlay.svgCalls).toBe(0);

    surface.renderScene(sceneWithConnectOverlay(overlay, { hoveredNodeId: "n1" }));
    expect(overlay.svgCalls).toBe(1);

    surface.renderScene(
      sceneWithConnectOverlay(overlay, {
        selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      }),
    );
    expect(overlay.svgCalls).toBe(2);

    surface.renderScene(
      sceneWithConnectOverlay(overlay, {
        connectPreview: draggingPreviewFixture(),
      }),
    );
    expect(overlay.svgCalls).toBe(3);
  });

  it("does not gate on activeToolId connect", () => {
    const overlay = mockConnectOverlay();
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);

    surface.renderScene({
      ...sceneWithConnectOverlay(overlay, { hoveredNodeId: "n1" }),
      activeToolId: "connect",
    });
    expect(overlay.svgCalls).toBe(1);
  });
});

describe("Connect overlay render gating — Canvas2dSurface", () => {
  it("invokes overlay when hoveredNodeId is set or preview is dragging", () => {
    const overlay = mockConnectOverlay();
    const surface = new Canvas2dSurface();
    surface.resize(200, 200);

    const idleCtx = mockContext();
    surface.renderToContext(idleCtx.ctx, sceneWithConnectOverlay(overlay), null);
    expect(overlay.canvasCalls).toBe(0);

    const hoverCtx = mockContext();
    surface.renderToContext(
      hoverCtx.ctx,
      sceneWithConnectOverlay(overlay, { hoveredNodeId: "n1" }),
      null,
    );
    expect(overlay.canvasCalls).toBe(1);
  });
});

describe("Property: hover/drag/selection gating", () => {
  it("connect overlay renderers run iff hovered, single-selected, or dragging", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (hovered, selected, dragging, useSvg) => {
          const overlay = mockConnectOverlay();
          const shouldInvoke = hovered || selected || dragging;
          const scene = sceneWithConnectOverlay(overlay, {
            hoveredNodeId: hovered ? "n1" : null,
            selection: selected
              ? { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] }
              : { nodeIds: [], connectorIds: [], groupIds: [] },
            connectPreview: dragging ? draggingPreviewFixture() : null,
          });

          if (useSvg) {
            const container = document.createElement("div");
            const surface = new SvgSurface();
            surface.mount(container);
            surface.renderScene(scene);
            expect(overlay.svgCalls).toBe(shouldInvoke ? 1 : 0);
          } else {
            const surface = new Canvas2dSurface();
            surface.resize(200, 200);
            const { ctx } = mockContext();
            surface.renderToContext(ctx, scene, null);
            expect(overlay.canvasCalls).toBe(shouldInvoke ? 1 : 0);
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
