// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";

import {
  DiagramEngine,
  InteractionController,
  ViewportController,
  DefaultHitTester,
  computeGroupBounds,
  computeTransformOverlayRect,
  createLockSelectionCommand,
  createNodeRecord,
  createUnlockSelectionCommand,
  asNodeId,
  rectCenter,
} from "@drwr/core";

import { DIAGRAM_MVP_CONFIG } from "../config";
import { basicShapesPlugin } from "../plugin";
import { SQUARE_TYPE_ID } from "../shapes";
import { groupRotationHandlePosition } from "../overlay/groupSelectionGeometry";
import { pointerAngleDeg, rotationHandlePosition } from "../tools/rotationHandleGeometry";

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

function setupEngine(rotation = 0) {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.documentStore.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: SQUARE_TYPE_ID,
      bounds: { x: 100, y: 100, width: 80, height: 80 },
      rotation,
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

describe("RotationHandleTool", () => {
  it("hits the handle at the oriented position on a rotated node", () => {
    const { engine, interaction, container } = setupEngine(45);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);
    const screen = { x: handle.x, y: handle.y };

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: screen.x, clientY: screen.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.gestureSession.kind).toBe("rotateNode");

    interaction.unmount();
    container.remove();
  });

  it("keeps the node selected when rotation drag starts so the selection box stays visible", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );

    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.getSelection().nodeIds).toEqual([node.id]);

    interaction.unmount();
    container.remove();
  });

  it("does not start marquee selection when dragging the rotation handle outside the node body", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: handle.x + 40, clientY: handle.y + 40 }),
    );

    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.getMarqueeRect()).toBeNull();

    interaction.unmount();
    container.remove();
  });

  it("blocks move tool while rotation gesture is active", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointermove", { clientX: handle.x + 20, clientY: handle.y }));

    const center = rectCenter(node.bounds);
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: center.x, clientY: center.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);
    expect(engine.gestureSession.kind).toBe("rotateNode");

    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: handle.x + 20, clientY: handle.y }),
    );
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("does not jump rotation on the first pointer move from a rotated node", () => {
    const { engine, interaction, container } = setupEngine(45);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x + 2, clientY: handle.y + 1, button: 0 }),
    );
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: handle.x + 2, clientY: handle.y + 1 }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.rotation).toBe(45);

    interaction.unmount();
    container.remove();
  });

  it("pushes exactly one history entry on drag release", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointermove", { clientX: handle.x + 30, clientY: handle.y - 10 }));
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: handle.x + 30, clientY: handle.y - 10 }),
    );

    expect(engine.commandHistory.pastCount).toBe(1);
    expect(engine.documentStore.getDocument().nodes[0]!.rotation).not.toBe(0);

    interaction.unmount();
    container.remove();
  });

  it("pushes zero history entries when net rotation delta is 0", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointerup", { clientX: handle.x, clientY: handle.y }));

    expect(engine.commandHistory.pastCount).toBe(0);
    expect(engine.documentStore.getDocument().nodes[0]!.rotation).toBe(node.rotation);

    interaction.unmount();
    container.remove();
  });
});

describe("RotationHandleTool snap behavior (Task 10.2)", () => {
  it("snap on: rotation lands on a 15° step, commit matches preview, single history entry", () => {
    const { engine, interaction, container } = setupEngine(0);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);
    const beforeAabb = computeTransformOverlayRect(node);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 200, clientY: 100 }));

    const previewRotation = engine.documentStore.getDocument().nodes[0]!.rotation;
    expect(previewRotation % DIAGRAM_MVP_CONFIG.rotationStepDeg).toBe(0);

    // The snapped rotation changes the axis-aligned overlay rect.
    const previewAabb = computeTransformOverlayRect(engine.documentStore.getDocument().nodes[0]!);
    expect(previewAabb).not.toEqual(beforeAabb);

    container.dispatchEvent(pointerEvent("pointerup", { clientX: 200, clientY: 100 }));

    const committed = engine.documentStore.getDocument().nodes[0]!;
    expect(committed.rotation).toBe(previewRotation);
    expect(committed.rotation % DIAGRAM_MVP_CONFIG.rotationStepDeg).toBe(0);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("snap off: rotation follows the continuous pointer angle", () => {
    const { engine, interaction, container } = setupEngine(0);
    engine.setGridSnapEnabled(false);
    const node = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(node);
    const center = rectCenter(node.bounds);
    const expected = pointerAngleDeg({ x: 205, y: 97 }, center);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 205, clientY: 97 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 205, clientY: 97 }));

    const committed = engine.documentStore.getDocument().nodes[0]!;
    expect(committed.rotation).toBeCloseTo(expected, 6);
    // The chosen pointer yields an angle that is not on a 15° step.
    expect(committed.rotation % DIAGRAM_MVP_CONFIG.rotationStepDeg).not.toBe(0);
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });
});

describe("Property 7b: rotation handle single history entry", () => {
  it("each drag session yields at most one history entry", () => {
    fc.assert(
      fc.property(fc.integer({ min: -120, max: 120 }), (dx) => {
        const { engine, interaction, container } = setupEngine(15);
        const node = engine.documentStore.getDocument().nodes[0]!;
        const handle = rotationHandlePosition(node);
        const before = engine.commandHistory.pastCount;

        container.dispatchEvent(
          pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
        );
        container.dispatchEvent(
          pointerEvent("pointermove", { clientX: handle.x + dx, clientY: handle.y + dx * 0.5 }),
        );
        container.dispatchEvent(
          pointerEvent("pointerup", { clientX: handle.x + dx, clientY: handle.y + dx * 0.5 }),
        );

        expect(engine.commandHistory.pastCount - before).toBeLessThanOrEqual(1);

        interaction.unmount();
        container.remove();
      }),
      { numRuns: 25 },
    );
  });
});

function setupGroupRotate() {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  const ids = [asNodeId("n1"), asNodeId("n2")];
  engine.documentStore.addNode(
    createNodeRecord({
      id: ids[0]!,
      type: SQUARE_TYPE_ID,
      bounds: { x: 100, y: 100, width: 80, height: 80 },
    }),
  );
  engine.documentStore.addNode(
    createNodeRecord({
      id: ids[1]!,
      type: SQUARE_TYPE_ID,
      bounds: { x: 220, y: 120, width: 80, height: 80 },
      rotation: 10,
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

describe("RotationHandleTool group rotate", () => {
  it("group rotation handle drag rotates all nodes with one undo entry", () => {
    const { engine, interaction, container, ids } = setupGroupRotate();
    const nodes = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    const groupBounds = computeGroupBounds(nodes);
    const handle = groupRotationHandlePosition(groupBounds);
    const startRotations = nodes.map((n) => n.rotation);

    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    expect(engine.gestureSession.kind).toBe("rotateNodes");
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: handle.x + 40, clientY: handle.y + 30 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: handle.x + 40, clientY: handle.y + 30 }),
    );

    const updated = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    expect(updated[0]!.rotation).not.toBe(startRotations[0]);
    expect(updated[1]!.rotation).not.toBe(startRotations[1]);
    expect(engine.commandHistory.pastCount).toBe(1);

    engine.undo();
    const restored = ids.map((id) => engine.documentStore.getDocument().nodes.find((n) => n.id === id)!);
    expect(restored[0]!.rotation).toBe(startRotations[0]);
    expect(restored[1]!.rotation).toBe(startRotations[1]);

    interaction.unmount();
    container.remove();
  });
});

describe("RotationHandleTool Edit_Gate", () => {
  it("refuses rotate while locked and succeeds after unlock", () => {
    const { engine, interaction, container } = setupEngine(0);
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
    const startRotation = engine.documentStore.getDocument().nodes[0]!.rotation;

    const lockedNode = engine.documentStore.getDocument().nodes[0]!;
    const handle = rotationHandlePosition(lockedNode);
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle.x, clientY: handle.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(false);
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: handle.x + 40, clientY: handle.y + 40 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: handle.x + 40, clientY: handle.y + 40 }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.rotation).toBe(startRotation);
    expect(engine.commandHistory.pastCount).toBe(pastAfterLock);

    const lockedGroupId = engine.documentStore.getDocument().groups![0]!.id;
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [lockedGroupId] });
    const unlock = createUnlockSelectionCommand(
      engine.documentStore,
      engine.getSelection(),
    );
    expect(unlock).not.toBeNull();
    engine.execute(unlock!);

    const unlocked = engine.documentStore.getDocument().nodes[0]!;
    const handle2 = rotationHandlePosition(unlocked);
    container.dispatchEvent(
      pointerEvent("pointerdown", { clientX: handle2.x, clientY: handle2.y, button: 0 }),
    );
    expect(engine.gestureSession.isActive()).toBe(true);
    container.dispatchEvent(
      pointerEvent("pointermove", { clientX: handle2.x + 40, clientY: handle2.y + 40 }),
    );
    container.dispatchEvent(
      pointerEvent("pointerup", { clientX: handle2.x + 40, clientY: handle2.y + 40 }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.rotation).not.toBe(startRotation);

    interaction.unmount();
    container.remove();
  });
});
