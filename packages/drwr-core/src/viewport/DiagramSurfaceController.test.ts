// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramSurfaceController } from "./DiagramSurfaceController";
import { createSendToBackCommand } from "../commands/zOrder";
import { DiagramEngine } from "../engine/DiagramEngine";
import { PluginHost } from "../plugins/PluginHost";
import { unionTransformOverlayAabb } from "../geometry";
import { computeTransformOverlayRect, sortedSceneItemsForRender } from "../render";
import { SvgSurface } from "../render";
import type { GridRenderContext, SceneRenderContext } from "../render/types";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeId } from "../types";

function mountController(): {
  engine: DiagramEngine;
  controller: DiagramSurfaceController;
  container: HTMLElement;
  renderScene: ReturnType<typeof vi.spyOn>;
  renderGrid: ReturnType<typeof vi.spyOn>;
  lastCtx: () => SceneRenderContext | undefined;
  lastGridCtx: () => GridRenderContext | undefined;
} {
  const engine = new DiagramEngine();
  const renderScene = vi.spyOn(SvgSurface.prototype, "renderScene");
  const renderGrid = vi.spyOn(SvgSurface.prototype, "renderGrid");
  const controller = new DiagramSurfaceController(engine);
  const container = document.createElement("div");
  Object.defineProperty(container, "clientWidth", { value: 800, configurable: true });
  Object.defineProperty(container, "clientHeight", { value: 600, configurable: true });
  document.body.appendChild(container);
  controller.mount(container);

  const lastCtx = (): SceneRenderContext | undefined => {
    const calls = renderScene.mock.calls;
    if (calls.length === 0) return undefined;
    return calls[calls.length - 1]![0] as SceneRenderContext;
  };

  const lastGridCtx = (): GridRenderContext | undefined => {
    const calls = renderGrid.mock.calls;
    if (calls.length === 0) return undefined;
    return calls[calls.length - 1]![0] as GridRenderContext;
  };

  return { engine, controller, container, renderScene, renderGrid, lastCtx, lastGridCtx };
}

function seedNode(engine: DiagramEngine, id: string): NodeId {
  const nodeId = asNodeId(id);
  engine.documentStore.addNode(
    createNodeRecord({
      id: nodeId,
      type: "square",
      bounds: { x: 32, y: 48, width: 80, height: 80 },
    }),
  );
  return nodeId;
}

/** Flush one coalesced event-driven paint scheduled via requestAnimationFrame. */
async function flushScheduledRender(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

describe("DiagramSurfaceController rerender events", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("mounts and renders when no canvas tools are registered", () => {
    const engine = new DiagramEngine({
      pluginHost: new PluginHost({ registerBuiltinTools: false }),
    });
    const renderScene = vi.spyOn(SvgSurface.prototype, "renderScene");
    const controller = new DiagramSurfaceController(engine);
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: 400, configurable: true });
    Object.defineProperty(container, "clientHeight", { value: 300, configurable: true });
    document.body.appendChild(container);

    expect(() => controller.mount(container)).not.toThrow();
    const ctx = renderScene.mock.calls.at(-1)?.[0] as SceneRenderContext | undefined;
    expect(ctx?.activeToolId).toBeUndefined();

    controller.unmount();
  });

  it("re-renders the scene when tool:changed fires", async () => {
    const { engine, renderScene } = mountController();

    const before = renderScene.mock.calls.length;
    engine.eventBus.emit("tool:changed", { toolId: "connect" });
    await flushScheduledRender();

    expect(renderScene.mock.calls.length).toBe(before + 1);
  });

  it("re-renders the scene when connectPreview:changed fires", async () => {
    const { engine, renderScene } = mountController();

    const before = renderScene.mock.calls.length;
    engine.eventBus.emit("connectPreview:changed", { preview: null });
    await flushScheduledRender();

    expect(renderScene.mock.calls.length).toBe(before + 1);
  });

  it("re-renders the scene when gesture:preview fires", async () => {
    const { engine, renderScene } = mountController();
    const nodeId = seedNode(engine, "n1");
    await flushScheduledRender();

    const before = renderScene.mock.calls.length;
    engine.beginGesture("rotateNode", nodeId);
    await flushScheduledRender();

    expect(renderScene.mock.calls.length).toBe(before + 1);
  });

  it("coalesces many node:moved events into one paint per animation frame", async () => {
    const { engine, renderScene } = mountController();
    const ids = ["a", "b", "c", "d", "e"].map((id) => seedNode(engine, id));
    await flushScheduledRender();

    const before = renderScene.mock.calls.length;
    engine.documentStore.updateNodes(
      ids.map((id, index) => ({
        id,
        patch: { bounds: { x: index * 10, y: 0, width: 80, height: 80 } },
      })),
    );
    expect(renderScene.mock.calls.length).toBe(before);
    await flushScheduledRender();
    expect(renderScene.mock.calls.length).toBe(before + 1);
  });

  it("re-renders the grid with an updated display unit when viewport zoom changes", async () => {
    const { engine, renderGrid, lastGridCtx } = mountController();

    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });
    await flushScheduledRender();
    expect(lastGridCtx()?.displayGridUnitPx).toBe(16);

    const before = renderGrid.mock.calls.length;
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.1 });
    await flushScheduledRender();

    expect(renderGrid.mock.calls.length).toBeGreaterThan(before);
    expect(lastGridCtx()?.displayGridUnitPx).toBe(128);
    expect(lastGridCtx()?.baseGridUnitPx).toBe(16);
  });
});

/**
 * Manual verification checklist (Task 6.3):
 * - Zoom 25% → coarser grid; move selected shape → snaps to 32-unit grid; zoom 100% → still on 16-unit grid
 * - Zoom 200% → finer grid; drop new shape → snaps to 8-unit grid; unselected shapes do not jump
 */
describe("Property 5: Unselected nodes stable on zoom change", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("leaves unselected node bounds unchanged when zoom crosses adaptation thresholds", () => {
    const { engine } = mountController();
    const nodeId = asNodeId("off-grid");
    engine.documentStore.addNode(
      createNodeRecord({
        id: nodeId,
        type: "square",
        bounds: { x: 17, y: 23, width: 80, height: 80 },
      }),
    );
    const boundsBefore = structuredClone(engine.documentStore.getDocument().nodes[0]!.bounds);

    for (const zoom of [0.1, 1.0, 3.0] as const) {
      engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom });
      expect(engine.getEffectiveGridUnit()).toBe(
        zoom === 0.1 ? 128 : zoom === 3.0 ? 8 : 16,
      );
      expect(engine.documentStore.getDocument().nodes[0]!.bounds).toEqual(boundsBefore);
    }
  });
});

describe("DiagramSurfaceController transform overlay derivation (Task 6.3)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("includes transformOverlay during move, scale, and resize gestures", () => {
    const { engine, controller, lastCtx } = mountController();
    const nodeId = seedNode(engine, "n1");
    const node = engine.documentStore.getDocument().nodes[0]!;

    for (const kind of ["moveNode", "scaleNode", "resizeNode"] as const) {
      engine.beginGesture(kind, nodeId);
      if (kind === "moveNode") {
        engine.gestureSession.preview((store) =>
          store.updateNode(nodeId, { bounds: { ...node.bounds, x: 64, y: 64 } }),
        );
      } else if (kind === "scaleNode") {
        engine.gestureSession.preview((store) =>
          store.updateNode(nodeId, { scaleX: 1.5, scaleY: 1.5 }),
        );
      } else {
        engine.gestureSession.preview((store) =>
          store.updateNode(nodeId, {
            scaleX: 1.5,
            scaleY: 1.25,
            bounds: { ...node.bounds, x: 40, y: 45 },
          }),
        );
      }
      controller.render();
      expect(lastCtx()?.transformOverlay).toBeDefined();
      engine.cancelGesture();
    }
  });

  it("omits transformOverlay during rotate gestures", () => {
    const { engine, controller, lastCtx } = mountController();
    const nodeId = seedNode(engine, "n1");

    engine.beginGesture("rotateNode", nodeId);
    engine.gestureSession.preview((store) => store.updateNode(nodeId, { rotation: 45 }));
    controller.render();

    expect(lastCtx()?.transformOverlay).toBeUndefined();
    engine.cancelGesture();
  });

  it("omits transformOverlay when no gesture and no placement preview", () => {
    const { controller, lastCtx } = mountController();
    controller.render();
    expect(lastCtx()?.transformOverlay).toBeUndefined();
  });

  it("re-renders with updated paint order after send-to-back", async () => {
    const { engine, renderScene, lastCtx } = mountController();
    const low = asNodeId("low");
    const high = asNodeId("high");
    engine.documentStore.addNode(
      createNodeRecord({
        id: low,
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: high,
        type: "square",
        bounds: { x: 10, y: 10, width: 40, height: 40 },
        zIndex: 1,
      }),
    );
    await flushScheduledRender();

    const before = renderScene.mock.calls.length;
    const cmd = createSendToBackCommand(engine.documentStore, high);
    expect(cmd).not.toBeNull();
    engine.execute(cmd!);
    await flushScheduledRender();
    expect(renderScene.mock.calls.length).toBeGreaterThan(before);

    const doc = lastCtx()?.document;
    expect(doc).toBeDefined();
    const order = sortedSceneItemsForRender(doc!).map((item) =>
      item.kind === "node" ? String(item.node.id) : String(item.connector.id),
    );
    expect(order.slice(0, 2)).toEqual(["high", "low"]);
  });

  it("re-renders on grid:changed without mutating nodes", async () => {
    const { engine, renderScene } = mountController();
    const nodeId = seedNode(engine, "n1");
    await flushScheduledRender();
    const beforeNode = structuredClone(engine.documentStore.getDocument().nodes[0]!);
    const beforeCalls = renderScene.mock.calls.length;
    engine.setGridSnapEnabled(false);
    await flushScheduledRender();

    expect(renderScene.mock.calls.length).toBeGreaterThan(beforeCalls);
    expect(engine.documentStore.getDocument().nodes[0]).toEqual(beforeNode);
    expect(engine.getSelection().nodeIds).not.toContain(nodeId);
  });

  it("prefers placement preview ghost over gesture overlay", () => {
    const { engine, controller, lastCtx } = mountController();
    const nodeId = seedNode(engine, "n1");
    const previewNode = createNodeRecord({
      id: asNodeId("preview"),
      type: "square",
      bounds: { x: 128, y: 96, width: 80, height: 80 },
    });

    engine.beginGesture("moveNode", nodeId);
    engine.gestureSession.preview((store) =>
      store.updateNode(nodeId, { bounds: { x: 200, y: 200, width: 80, height: 80 } }),
    );
    engine.setPlacementPreview({
      rect: previewNode.bounds,
      snapped: true,
      node: previewNode,
    });
    controller.render();

    expect(lastCtx()?.placementGhost).toEqual(previewNode);
    expect(lastCtx()?.transformOverlay).toBeUndefined();
  });

  it("falls back to dashed overlay for rect-only placement preview", () => {
    const { engine, controller, lastCtx } = mountController();
    const previewRect = { x: 128, y: 96, width: 80, height: 80 };

    engine.setPlacementPreview({ rect: previewRect, snapped: true });
    controller.render();

    expect(lastCtx()?.transformOverlay?.rect).toEqual(previewRect);
    expect(lastCtx()?.transformOverlay?.snapped).toBe(true);
    expect(lastCtx()?.placementGhost).toBeUndefined();
  });

  it("omits transformOverlay for moveWaypoint gestures", () => {
    const { engine, controller, lastCtx } = mountController();
    const connectorId = engine.documentStore.createConnectorId();
    engine.beginGesture("moveWaypoint", connectorId, 0);
    controller.render();
    expect(lastCtx()?.transformOverlay).toBeUndefined();
    engine.cancelGesture();
  });
});

describe("DiagramSurfaceController snap guides and group overlay", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("forwards setSnapGuides into SceneRenderContext and omits when cleared", () => {
    const { engine, controller, lastCtx } = mountController();
    const guides = [{ kind: "grid" as const, axis: "x" as const, position: 64 }];

    engine.setSnapGuides(guides);
    controller.render();
    expect(lastCtx()?.snapGuides?.guides).toEqual(guides);

    engine.setSnapGuides(null);
    controller.render();
    expect(lastCtx()?.snapGuides).toBeUndefined();
  });

  it("omits snapGuides after snap is disabled mid-gesture", () => {
    const { engine, controller, lastCtx } = mountController();
    engine.setSnapGuides([{ kind: "center", axis: "y", position: 40 }]);
    controller.render();
    expect(lastCtx()?.snapGuides).toBeDefined();

    engine.setGridSnapEnabled(false);
    controller.render();
    expect(engine.getSnapGuides()).toBeNull();
    expect(lastCtx()?.snapGuides).toBeUndefined();
  });

  it("supplies union transformOverlay for moveNodes and resizeNodes", () => {
    const { engine, controller, lastCtx } = mountController();
    const a = seedNode(engine, "a");
    const b = asNodeId("b");
    engine.documentStore.addNode(
      createNodeRecord({
        id: b,
        type: "square",
        bounds: { x: 200, y: 100, width: 80, height: 80 },
      }),
    );
    engine.setSelection({ nodeIds: [a, b], connectorIds: [], groupIds: [] });
    const selected = engine.documentStore
      .getDocument()
      .nodes.filter((n) => n.id === a || n.id === b);
    const expected = unionTransformOverlayAabb(selected);

    for (const kind of ["moveNodes", "resizeNodes"] as const) {
      engine.beginGesture(kind, a);
      controller.render();
      expect(lastCtx()?.transformOverlay?.rect).toEqual(expected);
      expect(lastCtx()?.transformOverlay?.snapped).toBe(
        engine.documentStore.getDocument().grid.snapEnabled,
      );
      engine.cancelGesture();
    }
  });
});

describe("Property 11: Overlay visibility during gestures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("supplies transformOverlay for active move/scale/resize gestures regardless of snapEnabled", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("moveNode", "scaleNode", "resizeNode"),
        fc.boolean(),
        (kind, snapEnabled) => {
          const { engine, controller, lastCtx } = mountController();
          const nodeId = seedNode(engine, "n1");
          engine.setGridSnapEnabled(snapEnabled);

          engine.beginGesture(kind, nodeId);
          controller.render();

          expect(lastCtx()?.transformOverlay).toBeDefined();
          const node = engine.documentStore.getDocument().nodes[0]!;
          expect(lastCtx()?.transformOverlay?.rect).toEqual(computeTransformOverlayRect(node));

          engine.cancelGesture();
          document.body.innerHTML = "";
          vi.restoreAllMocks();
        },
      ),
      { numRuns: 24 },
    );
  });
});

describe("Property 1: Guides gated by Snap_Enabled and gesture lifetime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("SceneRenderContext.snapGuides absent when snap is off or guides are cleared", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom("keep", "clearGuides", "disableSnap"),
        fc.constantFrom(
          [{ kind: "grid" as const, axis: "x" as const, position: 64 }],
          [
            { kind: "center" as const, axis: "y" as const, position: 40 },
            { kind: "grid" as const, axis: "x" as const, position: 16 },
          ],
        ),
        (startWithGuides, endAction, guides) => {
          const { engine, controller, lastCtx } = mountController();
          seedNode(engine, "n1");
          engine.setGridSnapEnabled(true);

          if (startWithGuides) {
            engine.setSnapGuides(guides);
          }

          if (endAction === "clearGuides") {
            // Gesture / preview end path (tools call setSnapGuides(null)).
            engine.setSnapGuides(null);
          } else if (endAction === "disableSnap") {
            engine.setGridSnapEnabled(false);
          }

          controller.render();
          const shouldShow =
            startWithGuides && endAction === "keep" && engine.getSnapGuides() !== null;

          if (shouldShow) {
            expect(lastCtx()?.snapGuides?.guides).toEqual(guides);
          } else {
            expect(lastCtx()?.snapGuides).toBeUndefined();
            expect(engine.getSnapGuides()).toBeNull();
          }

          document.body.innerHTML = "";
          vi.restoreAllMocks();
        },
      ),
      { numRuns: 40 },
    );
  });
});
