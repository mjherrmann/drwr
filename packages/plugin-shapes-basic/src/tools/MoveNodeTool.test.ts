// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  InteractionController,
  ViewportController,
  DefaultHitTester,
  SNAP_THRESHOLD_SCREEN_PX,
  computeGroupBounds,
  computeNodeAlignmentSnap,
  computeTransformOverlayRect,
  createLockSelectionCommand,
  createMoveNodeCommand,
  createNodeRecord,
  createUnlockSelectionCommand,
  isRectCornerSnappedToGrid,
  mapLocalToWorld,
  snapNodeAabbTranslationDelta,
  snapPoint,
  snapScalar,
  asNodeId,
} from "@drwr/core";

import { basicShapesPlugin } from "../plugin";
import { createMoveNodeTool } from "./MoveNodeTool";
import {
  applyCornerRadiusPayload,
  getCornerRadius,
  SQUARE_TYPE_ID,
} from "../shapes";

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
    altKey?: boolean;
    metaKey?: boolean;
    ctrlKey?: boolean;
  },
): PointerEvent {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
}

function worldToClient(
  engine: DiagramEngine,
  world: { readonly x: number; readonly y: number },
): { readonly clientX: number; readonly clientY: number } {
  const { panX, panY, zoom } = engine.documentStore.getDocument().viewport;
  return {
    clientX: world.x * zoom + panX,
    clientY: world.y * zoom + panY,
  };
}

function setupMove(bounds = { x: 16, y: 16, width: 80, height: 80 }) {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({ id: asNodeId("n1"), type: SQUARE_TYPE_ID, bounds }),
  );
  engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });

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

describe("MoveNodeTool", () => {
  it("commits a single history entry after drag with grid snap", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 16, y: 16, width: 80, height: 80 },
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
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) as DOMRect;

    interaction.mount(container);

    const moved = vi.fn();
    engine.eventBus.on("node:moved", moved);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 88, clientY: 72, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 88, clientY: 72, button: 0 }));

    const node = engine.documentStore.getDocument().nodes[0]!;
    const aabb = computeTransformOverlayRect(node);
    expect(isRectCornerSnappedToGrid(aabb, 16)).toBe(true);
    expect(engine.commandHistory.pastCount).toBe(1);
    expect(moved).toHaveBeenCalledTimes(1);

    interaction.unmount();
    container.remove();
  });

  it("selects a shape on single click without creating a move history entry", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 16, y: 16, width: 80, height: 80 },
      }),
    );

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

    expect(engine.getSelection().nodeIds).toHaveLength(0);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 56, clientY: 56, button: 0 }));
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });
});

function setupGroupMove() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  const ids = [asNodeId("n1"), asNodeId("n2"), asNodeId("n3")];
  engine.documentStore.addNode(
    createNodeRecord({ id: ids[0]!, type: SQUARE_TYPE_ID, bounds: { x: 16, y: 16, width: 60, height: 60 } }),
  );
  engine.documentStore.addNode(
    createNodeRecord({ id: ids[1]!, type: SQUARE_TYPE_ID, bounds: { x: 100, y: 16, width: 60, height: 60 } }),
  );
  engine.documentStore.addNode(
    createNodeRecord({ id: ids[2]!, type: SQUARE_TYPE_ID, bounds: { x: 16, y: 100, width: 60, height: 60 } }),
  );
  engine.setSelection({ nodeIds: ids, connectorIds: [], groupIds: [] });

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
  return { engine, interaction, container, ids };
}

describe("MoveNodeTool group move", () => {
  it("dragging one of three selected nodes moves all with one undo entry", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    const startBounds = ids.map(
      (id) => ({ ...engine.documentStore.getDocument().nodes.find((n) => n.id === id)!.bounds }),
    );

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 46, clientY: 46, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 86, clientY: 66, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 86, clientY: 66, button: 0 }));

    const doc = engine.documentStore.getDocument();
    for (let i = 0; i < ids.length; i++) {
      const node = doc.nodes.find((n) => n.id === ids[i])!;
      expect(node.bounds.x).not.toBe(startBounds[i]!.x);
      expect(node.bounds.y).not.toBe(startBounds[i]!.y);
    }
    expect(engine.commandHistory.pastCount).toBe(1);
    expect(engine.gestureSession.kind).toBeNull();

    engine.undo();
    for (let i = 0; i < ids.length; i++) {
      const node = engine.documentStore.getDocument().nodes.find((n) => n.id === ids[i])!;
      expect(node.bounds).toEqual(startBounds[i]);
    }

    interaction.unmount();
    container.remove();
  });

  it("dragging inside the group bounds moves all selected nodes", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    const nodes = ids.map(
      (id) => engine.documentStore.getDocument().nodes.find((node) => node.id === id)!,
    );
    const groupBounds = computeGroupBounds(nodes);
    const gapX = groupBounds.x + groupBounds.width / 2;
    const gapY = groupBounds.y + groupBounds.height / 2;
    const startBounds = ids.map((id) => ({
      ...engine.documentStore.getDocument().nodes.find((node) => node.id === id)!.bounds,
    }));

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: gapX, clientY: gapY, button: 0 }),
    );
    // Group-bounds presses must claim the gesture immediately so marquee/select
    // cannot treat the gap as empty canvas.
    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.gestureSession.kind).toBe("moveNodes");
    expect(engine.getSelection().nodeIds).toEqual(ids);

    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: gapX + 40, clientY: gapY + 20, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: gapX + 40, clientY: gapY + 20, button: 0 }),
    );

    const doc = engine.documentStore.getDocument();
    for (let i = 0; i < ids.length; i++) {
      const node = doc.nodes.find((n) => n.id === ids[i])!;
      expect(node.bounds.x).not.toBe(startBounds[i]!.x);
      expect(node.bounds.y).not.toBe(startBounds[i]!.y);
    }
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("click without drag inside group bounds keeps selection and cancels gesture", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    const nodes = ids.map(
      (id) => engine.documentStore.getDocument().nodes.find((node) => node.id === id)!,
    );
    const groupBounds = computeGroupBounds(nodes);
    const gapX = groupBounds.x + groupBounds.width / 2;
    const gapY = groupBounds.y + groupBounds.height / 2;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: gapX, clientY: gapY, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: gapX, clientY: gapY, button: 0 }),
    );

    expect(engine.gestureSession.isActive()).toBe(false);
    expect(engine.getSelection().nodeIds).toEqual(ids);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("Cmd/Ctrl+click toggles a selected shape out of a multi-selection", () => {
    const { engine, interaction, container, ids } = setupGroupMove();

    // Center of n1 (bounds 16,16,60×60 → 46,46).
    container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 46,
        clientY: 46,
        button: 0,
        metaKey: true,
      }),
    );
    expect(engine.gestureSession.isActive()).toBe(false);
    expect(engine.getSelection().nodeIds.map(String).sort()).toEqual(
      [ids[1]!, ids[2]!].map(String).sort(),
    );

    container.dispatchEvent(
      pointerEvent("pointerup", {
        clientX: 46,
        clientY: 46,
        button: 0,
        metaKey: true,
      }),
    );
    // Re-add n1 with Cmd+click.
    container.dispatchEvent(
      pointerEvent("pointerdown", {
        clientX: 46,
        clientY: 46,
        button: 0,
        metaKey: true,
      }),
    );
    expect(engine.getSelection().nodeIds.map(String).sort()).toEqual(
      ids.map(String).sort(),
    );

    interaction.unmount();
    container.remove();
  });
});

describe("Property 7 (move branch): single undo per group move", () => {
  it("group move commit increases history depth by exactly one", () => {
    fc.assert(
      fc.property(fc.integer({ min: 10, max: 80 }), fc.integer({ min: 10, max: 80 }), (dx, dy) => {
        const { engine, interaction, container } = setupGroupMove();
        const before = engine.commandHistory.pastCount;

        container.dispatchEvent(pointerEvent("pointerdown", { clientX: 46, clientY: 46, button: 0 }));
        container.dispatchEvent(
          pointerEvent("pointermove", { clientX: 46 + dx, clientY: 46 + dy, button: 0 }),
        );
        container.dispatchEvent(
          pointerEvent("pointerup", { clientX: 46 + dx, clientY: 46 + dy, button: 0 }),
        );

        expect(engine.commandHistory.pastCount - before).toBe(1);

        interaction.unmount();
        container.remove();
      }),
      { numRuns: 20 },
    );
  });
});

describe("MoveNodeTool snap behavior (Task 8.3)", () => {
  it("snap on: live bounds AABB origin lands on the grid and commit matches final preview", () => {
    const { engine, interaction, container } = setupMove();
    const gridUnit = engine.getEffectiveGridUnit();

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 93, clientY: 69, button: 0 }));

    // The live preview mutates the store node before commit; capture it.
    const previewBounds = { ...engine.documentStore.getDocument().nodes[0]!.bounds };
    const previewAabb = computeTransformOverlayRect(engine.documentStore.getDocument().nodes[0]!);
    expect(isRectCornerSnappedToGrid(previewAabb, gridUnit)).toBe(true);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 93, clientY: 69, button: 0 }));

    const committed = engine.documentStore.getDocument().nodes[0]!.bounds;
    expect(committed).toEqual(previewBounds);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("snap off: applies the raw pointer delta without grid rounding", () => {
    const { engine, interaction, container } = setupMove();
    engine.setGridSnapEnabled(false);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 76, clientY: 67, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 76, clientY: 67, button: 0 }));

    const bounds = engine.documentStore.getDocument().nodes[0]!.bounds;
    expect(bounds.x).toBeCloseTo(36, 6);
    expect(bounds.y).toBeCloseTo(27, 6);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });
});

describe("MoveNodeTool zoom-scoped snap (Task 4.3)", () => {
  it("at zoom 0.15 snaps origin to the 64-unit effective grid", () => {
    // Large enough that the body center stays outside touch-min resize hits
    // (24 screen px → ~160 world at zoom 0.15).
    const { engine, interaction, container } = setupMove({
      x: 0,
      y: 0,
      width: 400,
      height: 400,
    });
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.15 });
    expect(engine.getEffectiveGridUnit()).toBe(64);

    const start = worldToClient(engine, { x: 200, y: 200 });
    const end = worldToClient(engine, { x: 260, y: 230 });
    const boundsBefore = { ...engine.documentStore.getDocument().nodes[0]!.bounds };

    container.dispatchEvent(pointerEvent("pointerdown", { ...start, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { ...end, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { ...end, button: 0 }));

    const node = engine.documentStore.getDocument().nodes[0]!;
    expect(node.bounds).not.toEqual(boundsBefore);
    const aabb = computeTransformOverlayRect(node);
    // Move snaps translation only; large AABB cannot have all corners on a 64-grid.
    expect(aabb.x % 64).toBe(0);
    expect(aabb.y % 64).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("at zoom 1.0 matches prior 16-unit base snap behavior", () => {
    const { engine, interaction, container } = setupMove();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });
    expect(engine.getEffectiveGridUnit()).toBe(16);

    const start = worldToClient(engine, { x: 56, y: 56 });
    const end = worldToClient(engine, { x: 88, y: 72 });

    container.dispatchEvent(pointerEvent("pointerdown", { ...start, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { ...end, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { ...end, button: 0 }));

    const node = engine.documentStore.getDocument().nodes[0]!;
    const aabb = computeTransformOverlayRect(node);
    expect(isRectCornerSnappedToGrid(aabb, 16)).toBe(true);

    interaction.unmount();
    container.remove();
  });
});

describe("Property 8: Move live/commit snap consistency", () => {
  it("committed bounds equal the last live-snapped preview; origin always on a minor grid", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -200, max: 200 }),
        fc.integer({ min: -200, max: 200 }),
        (dx, dy) => {
          const { engine, interaction, container } = setupMove();
          const gridUnit = engine.getEffectiveGridUnit();

          const startX = 56;
          const startY = 56;
          container.dispatchEvent(
            pointerEvent("pointerdown", { clientX: startX, clientY: startY, button: 0 }),
          );
          container.dispatchEvent(
            pointerEvent("pointermove", { clientX: startX + dx, clientY: startY + dy, button: 0 }),
          );
          const previewBounds = { ...engine.documentStore.getDocument().nodes[0]!.bounds };
          container.dispatchEvent(
            pointerEvent("pointerup", { clientX: startX + dx, clientY: startY + dy, button: 0 }),
          );

          const node = engine.documentStore.getDocument().nodes[0]!;
          expect(node.bounds).toEqual(previewBounds);
          const aabb = computeTransformOverlayRect(node);
          expect(Math.abs(aabb.x - snapScalar(aabb.x, gridUnit))).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(aabb.y - snapScalar(aabb.y, gridUnit))).toBeLessThanOrEqual(1e-9);

          interaction.unmount();
          container.remove();
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 3: move snap parity", () => {
  it("snapped bounds are independent of render backend kind", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );

    const gridUnit = engine.documentStore.getDocument().grid.gridUnitPx;
    const snapped = snapPoint({ x: 37, y: 53 }, gridUnit);

    engine.setRenderBackendKind("svg");
    engine.execute(
      createMoveNodeCommand(engine.documentStore, asNodeId("n1"), {
        x: snapped.x,
        y: snapped.y,
        width: 80,
        height: 80,
      }),
    );

    const svgBounds = { ...engine.documentStore.getDocument().nodes[0]!.bounds };
    engine.setRenderBackendKind("canvas2d");
    expect(engine.documentStore.getDocument().nodes[0]!.bounds).toEqual(svgBounds);
  });
});

describe("MoveNodeTool Alt+drag duplicate (Task 5.2)", () => {
  it("creates a clone, moves only the clone, and leaves the original in place", () => {
    const { engine, container } = setupMove();
    const original = engine.documentStore.getDocument().nodes[0]!;
    const originalBounds = { ...original.bounds };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0, altKey: true }),
    );

    // A clone was added and selected; the duplicate is its own history entry.
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);
    expect(engine.commandHistory.pastCount).toBe(1);
    const cloneId = engine.getSelection().nodeIds[0]!;
    expect(cloneId).not.toBe(original.id);
    expect(engine.gestureSession.kind).toBe("moveNode");

    container.dispatchEvent(pointerEvent("pointermove", { clientX: 93, clientY: 69 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 93, clientY: 69 }));

    const doc = engine.documentStore.getDocument();
    const originalAfter = doc.nodes.find((n) => n.id === original.id)!;
    expect(originalAfter.bounds).toEqual(originalBounds);
    // Duplicate create + coalesced move = two separate undo entries.
    expect(engine.commandHistory.pastCount).toBe(2);
  });

  it("copies adapter-owned corner radius onto the Alt+drag clone", () => {
    const { engine, interaction, container } = setupMove();
    const original = engine.documentStore.getDocument().nodes[0]!;
    applyCornerRadiusPayload(original, { cornerRadius: 12 });
    expect(getCornerRadius(original)).toBe(12);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0, altKey: true }),
    );

    const cloneId = engine.getSelection().nodeIds[0]!;
    expect(cloneId).not.toBe(original.id);
    const clone = engine.documentStore.getDocument().nodes.find((n) => n.id === cloneId)!;
    expect(getCornerRadius(clone)).toBe(12);
    expect(getCornerRadius(original)).toBe(12);

    interaction.unmount();
    container.remove();
  });

  it("duplicate create and move are separate undo entries", () => {
    const { engine, interaction, container } = setupMove();
    const original = engine.documentStore.getDocument().nodes[0]!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0, altKey: true }),
    );
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 93, clientY: 69 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 93, clientY: 69 }));

    expect(engine.commandHistory.pastCount).toBe(2);
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);

    // Undo the move: clone remains, original still untouched.
    engine.undo();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(2);

    // Undo the duplicate: clone is removed.
    engine.undo();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.documentStore.getDocument().nodes[0]!.id).toBe(original.id);

    interaction.unmount();
    container.remove();
  });

  it("Alt+drag over empty space does not create a clone or start a gesture", () => {
    const { engine, interaction, container } = setupMove();

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 400, clientY: 400, button: 0, altKey: true }),
    );

    expect(engine.documentStore.getDocument().nodes).toHaveLength(1);
    expect(engine.commandHistory.pastCount).toBe(0);
    expect(engine.gestureSession.isActive()).toBe(false);

    interaction.unmount();
    container.remove();
  });

  it("Alt+drag inside a multi-selection duplicates and moves the whole selection", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    const nodes = ids.map(
      (id) => engine.documentStore.getDocument().nodes.find((node) => node.id === id)!,
    );
    const groupBounds = computeGroupBounds(nodes);
    const gapX = groupBounds.x + groupBounds.width / 2;
    const gapY = groupBounds.y + groupBounds.height / 2;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: gapX, clientY: gapY, button: 0, altKey: true }),
    );
    expect(engine.documentStore.getDocument().nodes).toHaveLength(6);
    expect(engine.commandHistory.pastCount).toBe(1);

    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: gapX + 40, clientY: gapY + 20 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: gapX + 40, clientY: gapY + 20 }),
    );

    expect(engine.commandHistory.pastCount).toBe(2);
    expect(engine.getSelection().nodeIds).toHaveLength(3);
    for (const id of ids) {
      const original = engine.documentStore.getDocument().nodes.find((node) => node.id === id)!;
      expect(original.bounds).toEqual(nodes.find((node) => node.id === id)!.bounds);
    }

    interaction.unmount();
    container.remove();
  });
});

describe("MoveNodeTool port guard", () => {
  it("returns early from onPointerDown when pointer is on a port", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);
    engine.documentStore.addNode(
      createNodeRecord({ id: asNodeId("n1"), type: SQUARE_TYPE_ID, bounds: { x: 16, y: 16, width: 80, height: 80 } }),
    );

    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = engine.pluginHost.nodeRegistry.getPorts(node).find((p) => p.id === "east")!;
    const portWorld = mapLocalToWorld(east.local, node);

    const tool = createMoveNodeTool();
    const event = pointerEvent("pointerdown", {
      clientX: portWorld.x,
      clientY: portWorld.y,
      button: 0,
    });

    tool.onPointerDown?.(event, {
      engine,
      screenToWorld: (p) => p,
      worldToScreen: (p) => p,
      hitTest: () => ({ kind: "node", nodeId: node.id }),
      hitTestRect: () => ({ nodeIds: [], connectorIds: [], groupIds: [] }),
      pointerScreenPoint: () => portWorld,
      viewportBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
    });

    expect(engine.gestureSession.isActive()).toBe(false);
  });

  it("still starts drag when pointer down is on node body away from ports", () => {
    const { engine, interaction, container } = setupMove();
    const body = { x: 56, y: 56 };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: body.x, clientY: body.y, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: body.x + 40, clientY: body.y + 20 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: body.x + 40, clientY: body.y + 20 }));

    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).not.toBe(16);

    interaction.unmount();
    container.remove();
  });
});

describe("Property 9: Alt+drag leaves original in place", () => {
  it("original bounds are unchanged and the moved node id differs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -200, max: 200 }),
        fc.integer({ min: -200, max: 200 }),
        (dx, dy) => {
          const { engine, interaction, container } = setupMove();
          const original = engine.documentStore.getDocument().nodes[0]!;
          const originalBounds = { ...original.bounds };

          const startX = 56;
          const startY = 56;
          container.dispatchEvent(
            pointerEvent("pointerdown", {
              clientX: startX,
              clientY: startY,
              button: 0,
              altKey: true,
            }),
          );
          const movedId = engine.getSelection().nodeIds[0]!;
          container.dispatchEvent(
            pointerEvent("pointermove", { clientX: startX + dx, clientY: startY + dy }),
          );
          container.dispatchEvent(
            pointerEvent("pointerup", { clientX: startX + dx, clientY: startY + dy }),
          );

          const originalAfter = engine.documentStore
            .getDocument()
            .nodes.find((n) => n.id === original.id)!;
          expect(originalAfter.bounds).toEqual(originalBounds);
          expect(movedId).not.toBe(original.id);

          interaction.unmount();
          container.remove();
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("MoveNodeTool snap guides (Task 6.2)", () => {
  it("single move: sets guides when snap wins and clears on pointer-up", () => {
    const { engine, interaction, container } = setupMove({
      x: 16,
      y: 16,
      width: 80,
      height: 80,
    });
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("peer"),
        type: SQUARE_TYPE_ID,
        // Center at 238 (off-grid) so center snap is eligible vs grid.
        bounds: { x: 198, y: 16, width: 80, height: 80 },
      }),
    );

    // Unsnapped x=197 → center Δ to peer (1) beats grid Δ (−5).
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 237, clientY: 56, button: 0 }));

    const guides = engine.getSnapGuides();
    expect(guides).not.toBeNull();
    expect(guides!.length).toBeGreaterThan(0);
    expect(guides!.some((g) => g.kind === "center" && g.axis === "x")).toBe(true);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 237, clientY: 56, button: 0 }));
    expect(engine.getSnapGuides()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("group move: sets perimeter during drag and clears on pointer-up", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("peer"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 300, y: 16, width: 60, height: 60 },
      }),
    );

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 46, clientY: 46, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 86, clientY: 66, button: 0 }));

    expect(engine.gestureSession.kind).toBe("moveNodes");
    // Perimeter guides are set during drag (peer is far → no green snap guides).
    expect(engine.getDragPerimeter()).not.toBeNull();
    expect(engine.getSelection().nodeIds).toEqual(ids);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 86, clientY: 66, button: 0 }));
    expect(engine.getSnapGuides()).toBeNull();
    expect(engine.getDragPerimeter()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("snap off: no guides and unsnapped positions", () => {
    const { engine, interaction, container } = setupMove();
    engine.setGridSnapEnabled(false);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 76, clientY: 67, button: 0 }));
    expect(engine.getSnapGuides()).toBeNull();

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 76, clientY: 67, button: 0 }));
    expect(engine.getSnapGuides()).toBeNull();
    const bounds = engine.documentStore.getDocument().nodes[0]!.bounds;
    expect(bounds.x).toBeCloseTo(36, 6);
    expect(bounds.y).toBeCloseTo(27, 6);

    interaction.unmount();
    container.remove();
  });

  it("grid-winning pose matches snapNodeAabbTranslationDelta", () => {
    const { engine, interaction, container } = setupMove({
      x: 16,
      y: 16,
      width: 80,
      height: 80,
    });
    const gridUnit = engine.getEffectiveGridUnit();
    const startBounds = { ...engine.documentStore.getDocument().nodes[0]!.bounds };
    // Far from any peer; both axes within threshold of grid.
    const dx = 21;
    const dy = 5;

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: 56 + dx, clientY: 56 + dy, button: 0 }),
    );

    const unsnapped = {
      ...engine.documentStore.getDocument().nodes[0]!,
      bounds: {
        ...startBounds,
        x: startBounds.x + dx,
        y: startBounds.y + dy,
      },
    };
    const expected = snapNodeAabbTranslationDelta(unsnapped, gridUnit);
    const live = engine.documentStore.getDocument().nodes[0]!.bounds;
    expect(live.x).toBeCloseTo(startBounds.x + dx + expected.dx, 6);
    expect(live.y).toBeCloseTo(startBounds.y + dy + expected.dy, 6);
    const guides = engine.getSnapGuides();
    expect(guides).not.toBeNull();
    expect(guides!.every((g) => g.kind === "grid")).toBe(true);

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: 56 + dx, clientY: 56 + dy, button: 0 }),
    );
    expect(engine.getSnapGuides()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("group move excludes selected peers from center snap (Property 7 smoke)", () => {
    const { engine, interaction, container, ids } = setupGroupMove();
    const nodes = ids.map(
      (id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!,
    );
    const subjectUnion = computeGroupBounds(nodes);
    const peerCenterX = subjectUnion.x + subjectUnion.width / 2 + 3;
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("outside"),
        type: SQUARE_TYPE_ID,
        bounds: { x: peerCenterX - 30, y: 200, width: 60, height: 60 },
      }),
    );

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 46, clientY: 46, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 50, button: 0 }));

    const liveNodes = ids.map(
      (id) => engine.documentStore.getDocument().nodes.find((node) => node.id === id)!,
    );
    const snap = computeNodeAlignmentSnap({
      subjectAabb: computeGroupBounds(liveNodes),
      documentNodes: engine.documentStore.getDocument().nodes,
      excludeNodeIds: new Set(ids),
      gridUnit: engine.getEffectiveGridUnit(),
      thresholdWorld: SNAP_THRESHOLD_SCREEN_PX,
    });
    if (snap.guides.some((g) => g.kind === "center")) {
      const excludedCenters = ids.map((id) => {
        const n = engine.documentStore.getDocument().nodes.find((node) => node.id === id)!;
        const r = computeTransformOverlayRect(n);
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      for (const g of snap.guides.filter((guide) => guide.kind === "center")) {
        for (const c of excludedCenters) {
          const excludedPos = g.axis === "x" ? c.x : c.y;
          expect(Math.abs(g.position - excludedPos)).toBeGreaterThan(1e-6);
        }
      }
    }

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 50, button: 0 }));
    expect(engine.getSnapGuides()).toBeNull();

    interaction.unmount();
    container.remove();
  });
});

describe("MoveNodeTool Edit_Gate", () => {
  it("refuses move while locked and succeeds after unlock", () => {
    const { engine, interaction, container } = setupMove({
      x: 16,
      y: 16,
      width: 80,
      height: 80,
    });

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
    const startBounds = { ...engine.documentStore.getDocument().nodes[0]!.bounds };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 120, clientY: 100, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 120, clientY: 100, button: 0 }));

    expect(engine.documentStore.getDocument().nodes[0]!.bounds).toEqual(startBounds);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);

    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 56, clientY: 56, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 120, clientY: 100, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 120, clientY: 100, button: 0 }));

    expect(engine.documentStore.getDocument().nodes[0]!.bounds).not.toEqual(startBounds);

    interaction.unmount();
    container.remove();
  });
});
