// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  InteractionController,
  ViewportController,
  DefaultHitTester,
  SNAP_THRESHOLD_SCREEN_PX,
  buildResizeStartSnapshot,
  computeGroupBounds,
  computeNodeAlignmentSnap,
  computeTransformOverlayRect,
  createLockSelectionCommand,
  createUnlockSelectionCommand,
  mapLocalToWorld,
  mapLocalToWorldWithPose,
  computeResizePreview,
  createNodeRecord,
  asNodeId,
  resizeFreeEdgesFromHandleAnchor,
  unionTransformOverlayAabb,
  type ResizeHandleId,
} from "@drwr/core";

import { basicShapesPlugin } from "../plugin";
import { SQUARE_TYPE_ID } from "../shapes";
import { resizeHandlePositions } from "../tools/resizeHandleGeometry";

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

function setupEngine() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: SQUARE_TYPE_ID,
      bounds: { x: 50, y: 50, width: 100, height: 80 },
      scaleX: 1,
      scaleY: 1,
    }),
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

describe("ResizeHandleTool", () => {
  it("width-only resize changes scaleX and leaves base bounds unchanged", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const baseBounds = { ...node.bounds };
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 40, clientY: east.point.y }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 40, clientY: east.point.y }),
    );

    const updated = engine.documentStore.getDocument().nodes[0]!;
    expect(updated.bounds.width).toBe(baseBounds.width);
    expect(updated.bounds.height).toBe(baseBounds.height);
    expect(updated.scaleX).toBeGreaterThan(1);
    expect(updated.scaleY).toBe(1);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("does not start marquee selection when dragging a resize handle outside the node body", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 40, clientY: east.point.y }),
    );

    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.getMarqueeRect()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("height-only resize changes scaleY only", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const south = resizeHandlePositions(node).find((h) => h.id === "s")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: south.point.x, clientY: south.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: south.point.x, clientY: south.point.y + 30 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: south.point.x, clientY: south.point.y + 30 }),
    );

    const updated = engine.documentStore.getDocument().nodes[0]!;
    expect(updated.scaleY).toBeGreaterThan(1);
    expect(updated.scaleX).toBe(1);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("corner resize sets independent scaleX and scaleY with a single resizeNode entry", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const baseBounds = { ...node.bounds };
    const se = resizeHandlePositions(node).find((h) => h.id === "se")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: se.point.x, clientY: se.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: se.point.x + 40, clientY: se.point.y + 20 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: se.point.x + 40, clientY: se.point.y + 20 }),
    );

    const updated = engine.documentStore.getDocument().nodes[0]!;
    expect(updated.bounds.width).toBe(baseBounds.width);
    expect(updated.bounds.height).toBe(baseBounds.height);
    expect(updated.scaleX).toBeGreaterThan(1);
    expect(updated.scaleY).toBeGreaterThan(1);
    expect(updated.scaleX).not.toBeCloseTo(updated.scaleY, 3);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("second pointer-move tracks the cursor on the dragged handle", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;
    const firstTarget = { clientX: east.point.x + 25, clientY: east.point.y };
    const secondTarget = { clientX: east.point.x + 55, clientY: east.point.y };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointermove", firstTarget));
    container.dispatchEvent(pointerEvent("pointermove", secondTarget));

    const updated = engine.documentStore.getDocument().nodes[0]!;
    const snapshot = buildResizeStartSnapshot(
      createNodeRecord({
        id: asNodeId("n1"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 50, y: 50, width: 100, height: 80 },
      }),
      "e",
    );
    const pose = {
      scaleX: updated.scaleX,
      scaleY: updated.scaleY,
      boundsX: updated.bounds.x,
      boundsY: updated.bounds.y,
    };
    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    // With relative-movement offset correction, the handle edge moves by cursor
    // delta from its mathematical start position (not snapping to cursor).
    const mathHandleStart = mapLocalToWorld(snapshot.handleLocal, node);
    const cursorDeltaX = secondTarget.clientX - east.point.x; // 55
    expect(handleWorld.x).toBeCloseTo(mathHandleStart.x + cursorDeltaX, 4);
    expect(handleWorld.y).toBeCloseTo(mathHandleStart.y, 4);

    interaction.unmount();
    container.remove();
  });

  it("keeps the opposite edge anchored across sequential moves", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;
    const snapshot = buildResizeStartSnapshot(node, "e");
    const anchorBefore = { ...snapshot.anchorWorld };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 20, clientY: east.point.y }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 50, clientY: east.point.y }),
    );

    const updated = engine.documentStore.getDocument().nodes[0]!;
    const pose = {
      scaleX: updated.scaleX,
      scaleY: updated.scaleY,
      boundsX: updated.bounds.x,
      boundsY: updated.bounds.y,
    };
    const anchorAfter = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorAfter.x).toBeCloseTo(anchorBefore.x, 4);
    expect(anchorAfter.y).toBeCloseTo(anchorBefore.y, 4);

    interaction.unmount();
    container.remove();
  });
});

describe("ResizeHandleTool preview stability (regression)", () => {
  it("repeated moves to the same point converge to one scale (no big/small oscillation)", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;
    const target = { clientX: east.point.x + 40, clientY: east.point.y };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );

    const scales: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      container.dispatchEvent(pointerEvent("pointermove", target));
      scales.push(engine.documentStore.getDocument().nodes[0]!.scaleX);
    }

    for (const scale of scales) {
      expect(scale).toBeCloseTo(scales[0]!, 6);
    }
    expect(scales[0]!).toBeGreaterThan(1);

    interaction.unmount();
    container.remove();
  });
});

describe("ResizeHandleTool snap behavior (Task 9.2)", () => {
  it("snap on: committed scale matches the last live-snapped preview; base bounds unchanged", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const baseBounds = { ...node.bounds };
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 37, clientY: east.point.y }),
    );

    const previewNode = engine.documentStore.getDocument().nodes[0]!;
    const previewScale = { scaleX: previewNode.scaleX, scaleY: previewNode.scaleY };
    const previewBounds = { ...previewNode.bounds };

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 37, clientY: east.point.y }),
    );

    const committed = engine.documentStore.getDocument().nodes[0]!;
    expect(committed.scaleX).toBe(previewScale.scaleX);
    expect(committed.scaleY).toBe(previewScale.scaleY);
    expect(committed.scaleY).toBe(1);
    expect(committed.bounds.width).toBe(baseBounds.width);
    expect(committed.bounds.height).toBe(baseBounds.height);
    expect(committed.bounds.x).toBe(previewBounds.x);
    expect(committed.bounds.y).toBe(previewBounds.y);

    interaction.unmount();
    container.remove();
  });

  it("snap on at zoom 0.15: AABB alignment snap uses the 64-unit effective grid", () => {
    const { engine, interaction, container } = setupEngine();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.15 });
    expect(engine.getEffectiveGridUnit()).toBe(64);

    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node, 0.15).find((h) => h.id === "e")!;
    const cursor = { x: east.point.x + 21, y: east.point.y };
    const snapshot = buildResizeStartSnapshot(node, "e");

    // The tool applies a cursor offset: adjustedCursor = rawCursor - (pointerDown - mathHandle)
    const mathHandleWorld = mapLocalToWorld(snapshot.handleLocal, node);
    const adjustedCursor = {
      x: cursor.x - (east.point.x - mathHandleWorld.x),
      y: cursor.y - (east.point.y - mathHandleWorld.y),
    };

    const unsnapped = computeResizePreview(snapshot, adjustedCursor);
    const previewNode = {
      ...node,
      scaleX: unsnapped.scaleX,
      scaleY: unsnapped.scaleY,
      bounds: {
        ...snapshot.bounds,
        x: unsnapped.boundsX,
        y: unsnapped.boundsY,
      },
    };
    const snap = computeNodeAlignmentSnap({
      subjectAabb: computeTransformOverlayRect(previewNode),
      documentNodes: engine.documentStore.getDocument().nodes,
      excludeNodeIds: new Set([node.id]),
      gridUnit: 64,
      thresholdWorld: SNAP_THRESHOLD_SCREEN_PX / 0.15,
      resizeFreeEdges: resizeFreeEdgesFromHandleAnchor(snapshot.handleLocal, snapshot.anchorLocal),
    });
    const expected = computeResizePreview(snapshot, {
      x: adjustedCursor.x + snap.dx,
      y: adjustedCursor.y + snap.dy,
    });
    const down = worldToClient(engine, east.point);
    const move = worldToClient(engine, cursor);

    container.dispatchEvent(
      pointerEvent("pointerdown", { ...down, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", move),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", move),
    );

    const committed = engine.documentStore.getDocument().nodes[0]!;
    expect(committed.scaleX).toBe(expected.scaleX);
    expect(committed.scaleY).toBe(expected.scaleY);

    interaction.unmount();
    container.remove();
  });

  it("snap off: width-only resize still constrains to scaleX and preserves intrinsic bounds", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const baseBounds = { ...node.bounds };
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 30, clientY: east.point.y }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 30, clientY: east.point.y }),
    );

    const updated = engine.documentStore.getDocument().nodes[0]!;
    expect(updated.scaleX).toBeGreaterThan(1);
    expect(updated.scaleY).toBe(1);
    expect(updated.bounds.width).toBe(baseBounds.width);
    expect(updated.bounds.height).toBe(baseBounds.height);

    interaction.unmount();
    container.remove();
  });
});

describe("ResizeHandleTool mid-gesture node deletion", () => {
  it("cancels the gesture when the node is removed during drag", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);

    engine.documentStore.removeNode(asNodeId("n1"));
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 30, clientY: east.point.y }),
    );

    expect(engine.gestureSession.isActive()).toBe(false);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("cancels on pointer up when the node was removed during drag", () => {
    const { engine, interaction, container } = setupEngine();
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    engine.documentStore.removeNode(asNodeId("n1"));
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 30, clientY: east.point.y }),
    );

    expect(engine.gestureSession.isActive()).toBe(false);
    expect(engine.commandHistory.pastCount).toBe(0);

    interaction.unmount();
    container.remove();
  });
});

describe("Property 9: Resize axis constraints preserved", () => {
  it("only the handle's axis scales; intrinsic bounds width/height never change", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ResizeHandleId>("n", "s", "e", "w", "ne", "nw", "se", "sw"),
        fc.integer({ min: -40, max: 60 }),
        fc.integer({ min: -40, max: 60 }),
        fc.boolean(),
        (handleId, dx, dy, snap) => {
          const { engine, interaction, container } = setupEngine();
          if (!snap) engine.setGridSnapEnabled(false);
          const node = engine.documentStore.getDocument().nodes[0]!;
          const baseBounds = { ...node.bounds };
          const handle = resizeHandlePositions(node).find((h) => h.id === handleId)!;

          container.dispatchEvent(
            pointerEvent("pointerdown", {
              clientX: handle.point.x,
              clientY: handle.point.y,
              button: 0,
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointermove", {
              clientX: handle.point.x + dx,
              clientY: handle.point.y + dy,
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointerup", {
              clientX: handle.point.x + dx,
              clientY: handle.point.y + dy,
            }),
          );

          const updated = engine.documentStore.getDocument().nodes[0]!;
          expect(updated.bounds.width).toBe(baseBounds.width);
          expect(updated.bounds.height).toBe(baseBounds.height);
          if (handle.axis === "x") {
            expect(updated.scaleY).toBe(1);
          } else if (handle.axis === "y") {
            expect(updated.scaleX).toBe(1);
          }

          interaction.unmount();
          container.remove();
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 9: Gesture coalescing", () => {
  it("completed resize drag yields one undo entry with earliest previous and latest next", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ResizeHandleId>("n", "s", "e", "w", "ne", "nw", "se", "sw"),
        fc.integer({ min: 10, max: 50 }),
        fc.integer({ min: 10, max: 50 }),
        fc.integer({ min: 10, max: 50 }),
        (handleId, dx1, dx2, dy) => {
          const { engine, interaction, container } = setupEngine();
          engine.setGridSnapEnabled(false);
          const node = engine.documentStore.getDocument().nodes[0]!;
          const initialPose = {
            scaleX: node.scaleX,
            scaleY: node.scaleY,
            boundsX: node.bounds.x,
            boundsY: node.bounds.y,
          };
          const handle = resizeHandlePositions(node).find((h) => h.id === handleId)!;
          const before = engine.commandHistory.pastCount;

          container.dispatchEvent(
            pointerEvent("pointerdown", {
              clientX: handle.point.x,
              clientY: handle.point.y,
              button: 0,
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointermove", {
              clientX: handle.point.x + dx1,
              clientY: handle.point.y + (handle.axis === "x" ? 0 : dy),
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointermove", {
              clientX: handle.point.x + dx1 + dx2,
              clientY: handle.point.y + (handle.axis === "x" ? 0 : dy),
            }),
          );
          container.dispatchEvent(
            pointerEvent("pointerup", {
              clientX: handle.point.x + dx1 + dx2,
              clientY: handle.point.y + (handle.axis === "x" ? 0 : dy),
            }),
          );

          const committed = engine.documentStore.getDocument().nodes[0]!;
          const finalPose = {
            scaleX: committed.scaleX,
            scaleY: committed.scaleY,
            boundsX: committed.bounds.x,
            boundsY: committed.bounds.y,
          };
          const changed =
            finalPose.scaleX !== initialPose.scaleX ||
            finalPose.scaleY !== initialPose.scaleY ||
            finalPose.boundsX !== initialPose.boundsX ||
            finalPose.boundsY !== initialPose.boundsY;

          if (!changed) {
            expect(engine.commandHistory.pastCount - before).toBe(0);
            interaction.unmount();
            container.remove();
            return;
          }

          expect(engine.commandHistory.pastCount - before).toBe(1);

          engine.undo();
          const afterUndo = engine.documentStore.getDocument().nodes[0]!;
          expect(afterUndo.scaleX).toBe(initialPose.scaleX);
          expect(afterUndo.scaleY).toBe(initialPose.scaleY);
          expect(afterUndo.bounds.x).toBe(initialPose.boundsX);
          expect(afterUndo.bounds.y).toBe(initialPose.boundsY);

          engine.redo();
          const afterRedo = engine.documentStore.getDocument().nodes[0]!;
          expect(afterRedo.scaleX).toBe(finalPose.scaleX);
          expect(afterRedo.scaleY).toBe(finalPose.scaleY);
          expect(afterRedo.bounds.x).toBe(finalPose.boundsX);
          expect(afterRedo.bounds.y).toBe(finalPose.boundsY);

          interaction.unmount();
          container.remove();
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe("ResizeHandleTool anchoring via computeResizePreview", () => {
  it("opposite corner stays fixed for corner drags", () => {
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: SQUARE_TYPE_ID,
      bounds: { x: 50, y: 50, width: 100, height: 80 },
    });
    const snapshot = buildResizeStartSnapshot(node, "se");
    const pose = computeResizePreview(snapshot, { x: 200, y: 170 });
    const anchor = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchor.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchor.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });
});

function setupGroupResize() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  const ids = [asNodeId("n1"), asNodeId("n2")];
  engine.documentStore.addNode(
    createNodeRecord({
      id: ids[0]!,
      type: SQUARE_TYPE_ID,
      bounds: { x: 50, y: 50, width: 80, height: 80 },
    }),
  );
  engine.documentStore.addNode(
    createNodeRecord({
      id: ids[1]!,
      type: SQUARE_TYPE_ID,
      bounds: { x: 160, y: 50, width: 80, height: 80 },
    }),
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

describe("ResizeHandleTool group resize", () => {
  it("east handle drag scales both selected nodes with one undo entry", () => {
    const { engine, interaction, container, ids } = setupGroupResize();
    const nodes = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    const groupBounds = computeGroupBounds(nodes);
    const eastX = groupBounds.x + groupBounds.width;
    const eastY = groupBounds.y + groupBounds.height / 2;
    const startScales = nodes.map((n) => n.scaleX);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: eastX, clientY: eastY, button: 0 }));
    expect(engine.gestureSession.kind).toBe("resizeNodes");
    container.dispatchEvent(pointerEvent("pointermove", { clientX: eastX + 50, clientY: eastY }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: eastX + 50, clientY: eastY }));

    const updated = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    expect(updated[0]!.scaleX).toBeGreaterThan(startScales[0]!);
    expect(updated[1]!.scaleX).toBeGreaterThan(startScales[1]!);
    expect(engine.commandHistory.pastCount).toBe(1);

    engine.undo();
    const restored = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    expect(restored[0]!.scaleX).toBe(startScales[0]);
    expect(restored[1]!.scaleX).toBe(startScales[1]);

    interaction.unmount();
    container.remove();
  });
});

describe("ResizeHandleTool snap guides (Task 7.2)", () => {
  it("sets and clears guides during center/grid composition resize", () => {
    const { engine, interaction, container } = setupEngine();
    // Peer whose center is close on Y so a south resize can pick center or grid.
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("peer"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 250, y: 48, width: 100, height: 80 },
      }),
    );
    const node = engine.documentStore.getDocument().nodes[0]!;
    const south = resizeHandlePositions(node).find((h) => h.id === "s")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: south.point.x, clientY: south.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: south.point.x, clientY: south.point.y + 37 }),
    );

    // Perimeter guides always set during resize drag.
    expect(engine.getDragPerimeter()).not.toBeNull();

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: south.point.x, clientY: south.point.y + 37 }),
    );
    expect(engine.getSnapGuides()).toBeNull();
    expect(engine.getDragPerimeter()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("group resize uses union subject and clears guides on up", () => {
    const { engine, interaction, container, ids } = setupGroupResize();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("peer"),
        type: SQUARE_TYPE_ID,
        bounds: { x: 50, y: 250, width: 80, height: 80 },
      }),
    );
    const nodes = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    const groupBounds = computeGroupBounds(nodes);
    const eastX = groupBounds.x + groupBounds.width;
    const eastY = groupBounds.y + groupBounds.height / 2;

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: eastX, clientY: eastY, button: 0 }));
    expect(engine.gestureSession.kind).toBe("resizeNodes");
    container.dispatchEvent(pointerEvent("pointermove", { clientX: eastX + 37, clientY: eastY }));

    // Perimeter guides are always set during resize drag.
    expect(engine.getDragPerimeter()).not.toBeNull();

    const live = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    const union = unionTransformOverlayAabb(live);
    expect(union.width).toBeGreaterThan(nodes[0]!.bounds.width);

    // If peer guides emitted, selected nodes must not appear as winning center peers.
    const guides = engine.getSnapGuides();
    if (guides !== null && guides.some((g) => g.kind === "center")) {
      for (const id of ids) {
        const n = engine.documentStore.getDocument().nodes.find((node) => node.id === id)!;
        const r = computeTransformOverlayRect(n);
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        for (const g of guides.filter((guide) => guide.kind === "center")) {
          const excludedPos = g.axis === "x" ? cx : cy;
          expect(Math.abs(g.position - excludedPos)).toBeGreaterThan(1e-6);
        }
      }
    }

    container.dispatchEvent(pointerEvent("pointerup", { clientX: eastX + 37, clientY: eastY }));
    expect(engine.getSnapGuides()).toBeNull();
    expect(engine.getDragPerimeter()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("snap off: no guides during resize", () => {
    const { engine, interaction, container } = setupEngine();
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 30, clientY: east.point.y }),
    );
    expect(engine.getSnapGuides()).toBeNull();
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 30, clientY: east.point.y }),
    );
    expect(engine.getSnapGuides()).toBeNull();

    interaction.unmount();
    container.remove();
  });
});

describe("ResizeHandleTool Edit_Gate", () => {
  it("refuses resize while locked and succeeds after unlock", () => {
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

    const node = engine.documentStore.getDocument().nodes[0]!;
    const east = resizeHandlePositions(node).find((h) => h.id === "e")!;
    const startScaleX = node.scaleX;

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east.point.x, clientY: east.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east.point.x + 40, clientY: east.point.y }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east.point.x + 40, clientY: east.point.y }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.scaleX).toBe(startScaleX);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);
    expect(engine.gestureSession.isActive()).toBe(false);

    const lockedGroupId = engine.documentStore.getDocument().groups![0]!.id;
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [lockedGroupId] });
    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    const unlocked = engine.documentStore.getDocument().nodes[0]!;
    const east2 = resizeHandlePositions(unlocked).find((h) => h.id === "e")!;
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: east2.point.x, clientY: east2.point.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: east2.point.x + 40, clientY: east2.point.y }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: east2.point.x + 40, clientY: east2.point.y }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.scaleX).toBeGreaterThan(1);

    interaction.unmount();
    container.remove();
  });
});
