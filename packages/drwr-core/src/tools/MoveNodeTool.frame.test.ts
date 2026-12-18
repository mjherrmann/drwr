/**
 * Frame_Move — sole-frame drag translates spatial contents once.
 * Tasks 5.4–5.6 / Properties 4 & 8.
 */

// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  DiagramEngine,
  DefaultHitTester,
  InteractionController,
  ViewportController,
  asNodeId,
  createDeleteSelectionCommand,
  createMoveNodesCommand,
  createNodeRecord,
  createResizeNodeCommand,
  nodeAabbCenter,
  resolveFrameContentConnectors,
  resolveFrameContents,
  connectorHasTranslateableGeometry,
  translateConnectorGeometry,
  type DiagramPlugin,
  type IDocumentStore,
  type NodeId,
  type NodeRecord,
  type Rect,
} from "../index";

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

function stubRenderers() {
  return {
    svg: { drawLocal: () => {} },
    canvas2d: { drawLocal: () => {} },
    json: { serialize: () => ({}), deserialize: () => ({}) },
  };
}

const frameTestPlugin: DiagramPlugin = {
  id: "test-frame-move-shapes",
  install(ctx): void {
    ctx.nodeRegistry.register({
      typeId: "frame",
      stackBand: "frame",
      supportsRotation: false,
      createDefault(partial) {
        const base = createNodeRecord({
          id: partial?.id ?? asNodeId("frame-ph"),
          type: "frame",
          bounds: partial?.bounds ?? { x: 0, y: 0, width: 200, height: 200 },
        });
        return partial === undefined ? base : { ...base, ...partial };
      },
      getPorts: () => [],
      renderers: stubRenderers(),
    });
    ctx.nodeRegistry.register({
      typeId: "rectangle",
      createDefault(partial) {
        const base = createNodeRecord({
          id: partial?.id ?? asNodeId("rect-ph"),
          type: "rectangle",
          bounds: partial?.bounds ?? { x: 0, y: 0, width: 40, height: 40 },
        });
        return partial === undefined ? base : { ...base, ...partial };
      },
      getPorts: () => [],
      renderers: stubRenderers(),
    });
  },
};

function pointerEvent(
  type: string,
  init: { clientX: number; clientY: number; button?: number; pointerId?: number },
): PointerEvent {
  return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
}

function boundsOf(engine: DiagramEngine, id: NodeId): Rect {
  return { ...engine.documentStore.getDocument().nodes.find((n) => n.id === id)!.bounds };
}

function setupFrameMoveHarness(nodes: readonly NodeRecord[], selected: readonly NodeId[]) {
  const engine = new DiagramEngine();
  engine.registerPlugin(frameTestPlugin);
  engine.setGridSnapEnabled(false);
  for (const node of nodes) {
    engine.documentStore.addNode(node);
  }
  engine.setSelection({ nodeIds: [...selected], connectorIds: [], groupIds: [] });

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
  return { engine, interaction, container };
}

function applyFrameMove(
  store: IDocumentStore,
  frameId: NodeId,
  dx: number,
  dy: number,
): void {
  const doc = store.getDocument();
  const contentIds = resolveFrameContents(doc, frameId);
  const moveIds = [frameId, ...contentIds];
  const entries = moveIds.flatMap((id) => {
    const node = doc.nodes.find((n) => n.id === id);
    if (node === undefined) return [];
    return [
      {
        nodeId: id,
        previousBounds: { ...node.bounds },
        nextBounds: {
          ...node.bounds,
          x: node.bounds.x + dx,
          y: node.bounds.y + dy,
        },
      },
    ];
  });
  const connectorEntries = resolveFrameContentConnectors(doc, frameId, contentIds).flatMap(
    (connectorId) => {
      const connector = doc.connectors.find((c) => c.id === connectorId);
      if (connector === undefined || !connectorHasTranslateableGeometry(connector)) {
        return [];
      }
      const next = translateConnectorGeometry(connector, dx, dy);
      return [
        {
          connectorId,
          previousSource: connector.source,
          previousTarget: connector.target,
          previousWaypoints: connector.waypoints,
          nextSource: next.source,
          nextTarget: next.target,
          nextWaypoints: next.waypoints,
        },
      ];
    },
  );
  createMoveNodesCommand(entries, "Move frame", connectorEntries).apply(store);
}

describe("Frame_Move (Task 5.4)", () => {
  it("sole frame drag translates centers inside once; outside unchanged", () => {
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    const outsideId = asNodeId("outside");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: insideId,
          type: "rectangle",
          bounds: { x: 80, y: 80, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: outsideId,
          type: "rectangle",
          bounds: { x: 300, y: 0, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId],
    );
    const start = {
      frame: boundsOf(engine, frameId),
      inside: boundsOf(engine, insideId),
      outside: boundsOf(engine, outsideId),
    };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 40, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...start.frame,
      x: start.frame.x + 40,
      y: start.frame.y + 20,
    });
    expect(boundsOf(engine, insideId)).toEqual({
      ...start.inside,
      x: start.inside.x + 40,
      y: start.inside.y + 20,
    });
    expect(boundsOf(engine, outsideId)).toEqual(start.outside);
    expect(engine.commandHistory.pastCount).toBe(1);

    engine.undo();
    expect(boundsOf(engine, frameId)).toEqual(start.frame);
    expect(boundsOf(engine, insideId)).toEqual(start.inside);
    expect(boundsOf(engine, outsideId)).toEqual(start.outside);

    interaction.unmount();
    container.remove();
  });

  it("nested frame member translates once (no double apply)", () => {
    const outerId = asNodeId("outer");
    const nestedId = asNodeId("nested");
    const innerId = asNodeId("inner");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: outerId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 300, height: 300 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: nestedId,
          type: "frame",
          bounds: { x: 40, y: 40, width: 100, height: 100 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: innerId,
          type: "rectangle",
          bounds: { x: 70, y: 70, width: 20, height: 20 },
          zIndex: 2,
        }),
      ],
      [outerId],
    );
    const startNested = boundsOf(engine, nestedId);
    const startInner = boundsOf(engine, innerId);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 60, button: 0 }));

    expect(boundsOf(engine, nestedId)).toEqual({
      ...startNested,
      x: startNested.x + 30,
      y: startNested.y + 40,
    });
    expect(boundsOf(engine, innerId)).toEqual({
      ...startInner,
      x: startInner.x + 30,
      y: startInner.y + 40,
    });
    expect(engine.commandHistory.pastCount).toBe(1);

    interaction.unmount();
    container.remove();
  });

  it("empty contents still moves via moveNodes with one undo", () => {
    const frameId = asNodeId("frame");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 0,
        }),
      ],
      [frameId],
    );
    const start = boundsOf(engine, frameId);

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 100, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 130, clientY: 110, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 130, clientY: 110, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...start,
      x: start.x + 30,
      y: start.y + 10,
    });
    expect(engine.commandHistory.pastCount).toBe(1);
    engine.undo();
    expect(boundsOf(engine, frameId)).toEqual(start);

    interaction.unmount();
    container.remove();
  });

  it("multi-select frame+outside: drag outside member moves only selection (no spatial expand)", () => {
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    const otherId = asNodeId("other");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: insideId,
          type: "rectangle",
          bounds: { x: 80, y: 80, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: otherId,
          type: "rectangle",
          bounds: { x: 300, y: 0, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId, otherId],
    );
    const start = {
      frame: boundsOf(engine, frameId),
      inside: boundsOf(engine, insideId),
      other: boundsOf(engine, otherId),
    };

    // Drag the outside selected node — plain multi-select, not Frame_Move.
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 320, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 360, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 360, clientY: 40, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...start.frame,
      x: start.frame.x + 40,
      y: start.frame.y + 20,
    });
    expect(boundsOf(engine, otherId)).toEqual({
      ...start.other,
      x: start.other.x + 40,
      y: start.other.y + 20,
    });
    expect(boundsOf(engine, insideId)).toEqual(start.inside);

    interaction.unmount();
    container.remove();
  });

  it("multi-select frame+outside: drag frame uses Frame_Move (spatial contents, not outside)", () => {
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    const otherId = asNodeId("other");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: insideId,
          type: "rectangle",
          bounds: { x: 80, y: 80, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: otherId,
          type: "rectangle",
          bounds: { x: 300, y: 0, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId, otherId],
    );
    const start = {
      frame: boundsOf(engine, frameId),
      inside: boundsOf(engine, insideId),
      other: boundsOf(engine, otherId),
    };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 40, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...start.frame,
      x: start.frame.x + 40,
      y: start.frame.y + 20,
    });
    expect(boundsOf(engine, insideId)).toEqual({
      ...start.inside,
      x: start.inside.x + 40,
      y: start.inside.y + 20,
    });
    expect(boundsOf(engine, otherId)).toEqual(start.other);
    expect(engine.getSelection().nodeIds).toEqual([frameId]);

    interaction.unmount();
    container.remove();
  });

  it("after dragging one content off, Frame_Move still takes remaining even if leave stays co-selected", () => {
    const frameId = asNodeId("frame");
    const leaveId = asNodeId("leave");
    const stayId = asNodeId("stay");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 300, height: 300 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: leaveId,
          type: "rectangle",
          bounds: { x: 400, y: 40, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: stayId,
          type: "rectangle",
          bounds: { x: 200, y: 200, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      // Co-selected frame + already-off shape (regression for “move one off then frame”).
      [frameId, leaveId],
    );
    const before = {
      frame: boundsOf(engine, frameId),
      stay: boundsOf(engine, stayId),
      leave: boundsOf(engine, leaveId),
    };

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 70, clientY: 50, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 70, clientY: 50, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...before.frame,
      x: before.frame.x + 50,
      y: before.frame.y + 30,
    });
    expect(boundsOf(engine, stayId)).toEqual({
      ...before.stay,
      x: before.stay.x + 50,
      y: before.stay.y + 30,
    });
    expect(boundsOf(engine, leaveId)).toEqual(before.leave);

    interaction.unmount();
    container.remove();
  });

  it("drag frame while another node is selected still moves spatial contents", () => {
    // Regression: shape-onto-frame left the shape selected; next frame drag must
    // not require deselection before Frame_Move expands to contents.
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: insideId,
          type: "rectangle",
          bounds: { x: 120, y: 120, width: 40, height: 40 },
          zIndex: 1,
        }),
      ],
      [insideId],
    );
    const start = {
      frame: boundsOf(engine, frameId),
      inside: boundsOf(engine, insideId),
    };

    // Click the frame body outside the selected node's padded selection chrome.
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 40, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...start.frame,
      x: start.frame.x + 40,
      y: start.frame.y + 20,
    });
    expect(boundsOf(engine, insideId)).toEqual({
      ...start.inside,
      x: start.inside.x + 40,
      y: start.inside.y + 20,
    });
    expect(engine.getSelection().nodeIds).toEqual([frameId]);

    interaction.unmount();
    container.remove();
  });

  it("Frame_Move over shapes sends the frame to the bottom of the frame band", () => {
    const backFrameId = asNodeId("back-frame");
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: backFrameId,
          type: "frame",
          bounds: { x: 400, y: 0, width: 100, height: 100 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 200, height: 200 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: insideId,
          type: "rectangle",
          bounds: { x: 80, y: 80, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId],
    );

    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 40, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 60, clientY: 40, button: 0 }));

    const doc = engine.documentStore.getDocument();
    const movedFrame = doc.nodes.find((n) => n.id === frameId)!;
    const otherFrame = doc.nodes.find((n) => n.id === backFrameId)!;
    const shape = doc.nodes.find((n) => n.id === insideId)!;
    expect(movedFrame.zIndex).toBeLessThan(otherFrame.zIndex);
    expect(movedFrame.zIndex).toBeLessThan(shape.zIndex);

    interaction.unmount();
    container.remove();
  });

  it("after moving one shape off the frame, remaining contents still Frame_Move", () => {
    const frameId = asNodeId("frame");
    const leaveId = asNodeId("leave");
    const stayId = asNodeId("stay");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 300, height: 300 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: leaveId,
          type: "rectangle",
          bounds: { x: 40, y: 40, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: stayId,
          type: "rectangle",
          bounds: { x: 200, y: 200, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId],
    );

    // Move one shape off the frame (shape was selected after prior placement).
    engine.setSelection({ nodeIds: [leaveId], connectorIds: [], groupIds: [] });
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 60, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 400, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 400, clientY: 60, button: 0 }));

    expect(nodeAabbCenter(boundsOf(engine, leaveId)).x).toBeGreaterThan(300);

    const before = {
      frame: boundsOf(engine, frameId),
      stay: boundsOf(engine, stayId),
      leave: boundsOf(engine, leaveId),
    };

    // Frame_Move should still take the remaining shape (no deselection required).
    engine.setSelection({ nodeIds: [frameId], connectorIds: [], groupIds: [] });
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 70, clientY: 50, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 70, clientY: 50, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...before.frame,
      x: before.frame.x + 50,
      y: before.frame.y + 30,
    });
    expect(boundsOf(engine, stayId)).toEqual({
      ...before.stay,
      x: before.stay.x + 50,
      y: before.stay.y + 30,
    });
    expect(boundsOf(engine, leaveId)).toEqual(before.leave);

    interaction.unmount();
    container.remove();
  });

  it("pointer-only: Frame_Move, drag one content off, Frame_Move keeps remaining", () => {
    const frameId = asNodeId("frame");
    const leaveId = asNodeId("leave");
    const stayId = asNodeId("stay");
    const { engine, interaction, container } = setupFrameMoveHarness(
      [
        createNodeRecord({
          id: frameId,
          type: "frame",
          bounds: { x: 0, y: 0, width: 300, height: 300 },
          zIndex: 0,
        }),
        createNodeRecord({
          id: leaveId,
          type: "rectangle",
          bounds: { x: 40, y: 40, width: 40, height: 40 },
          zIndex: 1,
        }),
        createNodeRecord({
          id: stayId,
          type: "rectangle",
          bounds: { x: 200, y: 200, width: 40, height: 40 },
          zIndex: 2,
        }),
      ],
      [frameId],
    );

    // 1) Initial Frame_Move with both contents
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 30, clientY: 10, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 30, clientY: 10, button: 0 }));

    expect(boundsOf(engine, leaveId).x).toBe(60);
    expect(boundsOf(engine, stayId).x).toBe(220);
    expect(engine.getSelection().nodeIds).toEqual([frameId]);

    // 2) Drag leave shape off (click shape while frame was selected)
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 80, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 420, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 420, clientY: 60, button: 0 }));

    expect(nodeAabbCenter(boundsOf(engine, leaveId)).x).toBeGreaterThan(
      boundsOf(engine, frameId).x + boundsOf(engine, frameId).width,
    );
    expect(engine.getSelection().nodeIds).toEqual([leaveId]);

    const before = {
      frame: boundsOf(engine, frameId),
      stay: boundsOf(engine, stayId),
      leave: boundsOf(engine, leaveId),
    };

    // 3) Frame_Move again — stay must ride along; leave stays put
    container.dispatchEvent(pointerEvent("pointerdown", { clientX: 30, clientY: 30, button: 0 }));
    container.dispatchEvent(pointerEvent("pointermove", { clientX: 80, clientY: 60, button: 0 }));
    container.dispatchEvent(pointerEvent("pointerup", { clientX: 80, clientY: 60, button: 0 }));

    expect(boundsOf(engine, frameId)).toEqual({
      ...before.frame,
      x: before.frame.x + 50,
      y: before.frame.y + 30,
    });
    expect(boundsOf(engine, stayId)).toEqual({
      ...before.stay,
      x: before.stay.x + 50,
      y: before.stay.y + 30,
    });
    expect(boundsOf(engine, leaveId)).toEqual(before.leave);

    interaction.unmount();
    container.remove();
  });

  it("resize frame leaves content bounds unchanged", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(frameTestPlugin);
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    engine.documentStore.addNode(
      createNodeRecord({
        id: frameId,
        type: "frame",
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: insideId,
        type: "rectangle",
        bounds: { x: 80, y: 80, width: 40, height: 40 },
        zIndex: 1,
      }),
    );
    const contentBefore = boundsOf(engine, insideId);
    createResizeNodeCommand(
      engine.documentStore,
      frameId,
      { scaleX: 1.5, scaleY: 1.5, boundsX: 0, boundsY: 0 },
      "both",
    ).apply(engine.documentStore);
    expect(boundsOf(engine, insideId)).toEqual(contentBefore);
  });
});

describe("Property 4: Frame_Move translates contents once (Task 5.5)", () => {
  it("centers inside move exactly once; outside unchanged", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 80, max: 300 }),
        fc.integer({ min: -60, max: 60 }),
        fc.integer({ min: -60, max: 60 }),
        fc.array(
          fc.record({
            inside: fc.boolean(),
            size: fc.integer({ min: 10, max: 40 }),
          }),
          { minLength: 0, maxLength: 5 },
        ),
        (frameSize, dx, dy, specs) => {
          const engine = new DiagramEngine();
          engine.registerPlugin(frameTestPlugin);
          const store = engine.documentStore;
          const frameId = asNodeId("frame");
          const frameBounds: Rect = { x: 0, y: 0, width: frameSize, height: frameSize };
          store.addNode(
            createNodeRecord({
              id: frameId,
              type: "frame",
              bounds: frameBounds,
              zIndex: 0,
            }),
          );
          const before = new Map<string, Rect>();
          before.set(String(frameId), { ...frameBounds });
          specs.forEach((spec, i) => {
            const id = asNodeId(`n${i}`);
            const bounds: Rect = spec.inside
              ? {
                  x: frameSize / 2 - spec.size / 2,
                  y: frameSize / 2 - spec.size / 2,
                  width: spec.size,
                  height: spec.size,
                }
              : {
                  x: frameSize + 20,
                  y: i * 50,
                  width: spec.size,
                  height: spec.size,
                };
            store.addNode(
              createNodeRecord({
                id,
                type: "rectangle",
                bounds,
                zIndex: i + 1,
              }),
            );
            before.set(String(id), { ...bounds });
          });

          const startDoc = store.getDocument();
          const expectedMove = new Set<string>([
            String(frameId),
            ...resolveFrameContents(startDoc, frameId).map(String),
          ]);
          applyFrameMove(store, frameId, dx, dy);

          for (const node of store.getDocument().nodes) {
            const start = before.get(String(node.id))!;
            if (expectedMove.has(String(node.id))) {
              expect(node.bounds).toEqual({
                ...start,
                x: start.x + dx,
                y: start.y + dy,
              });
            } else {
              expect(node.bounds).toEqual(start);
            }
          }
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 8: Multi-select does not auto-expand contents (Task 5.6)", () => {
  it("drag with frame + another selected unit moves only explicit selection", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -40, max: 40 }),
        fc.integer({ min: -40, max: 40 }),
        (dx, dy) => {
          const engine = new DiagramEngine();
          engine.registerPlugin(frameTestPlugin);
          const store = engine.documentStore;
          const frameId = asNodeId("frame");
          const insideId = asNodeId("inside");
          const otherId = asNodeId("other");
          store.addNode(
            createNodeRecord({
              id: frameId,
              type: "frame",
              bounds: { x: 0, y: 0, width: 200, height: 200 },
              zIndex: 0,
            }),
          );
          store.addNode(
            createNodeRecord({
              id: insideId,
              type: "rectangle",
              bounds: { x: 80, y: 80, width: 40, height: 40 },
              zIndex: 1,
            }),
          );
          store.addNode(
            createNodeRecord({
              id: otherId,
              type: "rectangle",
              bounds: { x: 300, y: 0, width: 40, height: 40 },
              zIndex: 2,
            }),
          );
          const startInside = { ...store.getDocument().nodes.find((n) => n.id === insideId)!.bounds };
          const startFrame = { ...store.getDocument().nodes.find((n) => n.id === frameId)!.bounds };
          const startOther = { ...store.getDocument().nodes.find((n) => n.id === otherId)!.bounds };

          // Multi-select path: only explicit selection — no resolveFrameContents.
          createMoveNodesCommand(
            [
              {
                nodeId: frameId,
                previousBounds: startFrame,
                nextBounds: {
                  ...startFrame,
                  x: startFrame.x + dx,
                  y: startFrame.y + dy,
                },
              },
              {
                nodeId: otherId,
                previousBounds: startOther,
                nextBounds: {
                  ...startOther,
                  x: startOther.x + dx,
                  y: startOther.y + dy,
                },
              },
            ],
            "Move nodes",
          ).apply(store);

          expect(store.getDocument().nodes.find((n) => n.id === insideId)!.bounds).toEqual(
            startInside,
          );
          expect(nodeAabbCenter(startInside)).toEqual(
            nodeAabbCenter(
              store.getDocument().nodes.find((n) => n.id === insideId)!.bounds,
            ),
          );
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe("Property 5 helpers used by Task 9.4", () => {
  it("delete frame leaves former content nodes in the document", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(frameTestPlugin);
    const frameId = asNodeId("frame");
    const insideId = asNodeId("inside");
    engine.documentStore.addNode(
      createNodeRecord({
        id: frameId,
        type: "frame",
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: insideId,
        type: "rectangle",
        bounds: { x: 80, y: 80, width: 40, height: 40 },
        zIndex: 1,
      }),
    );
    createDeleteSelectionCommand(engine.documentStore, {
      nodeIds: [frameId],
      connectorIds: [],
      groupIds: [],
    }, engine.pluginHost.nodeRegistry).apply(engine.documentStore);
    const ids = engine.documentStore.getDocument().nodes.map((n) => n.id);
    expect(ids).toEqual([insideId]);
  });
});

describe("Frame_Move after resize + connectors", () => {
  it("scaled frame includes shapes in the visual AABB outside Base_Bounds", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(frameTestPlugin);
    const frameId = asNodeId("frame");
    const inVisualId = asNodeId("in-visual");
    engine.documentStore.addNode(
      createNodeRecord({
        id: frameId,
        type: "frame",
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        scaleX: 1.5,
        scaleY: 1,
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: inVisualId,
        type: "rectangle",
        // center 225 — outside base 0..200, inside visual -50..250
        bounds: { x: 205, y: 80, width: 40, height: 40 },
        zIndex: 1,
      }),
    );

    expect(resolveFrameContents(engine.documentStore.getDocument(), frameId)).toEqual([
      inVisualId,
    ]);
    applyFrameMove(engine.documentStore, frameId, 10, 0);
    expect(boundsOf(engine, inVisualId)).toEqual({
      x: 215,
      y: 80,
      width: 40,
      height: 40,
    });
  });

  it("Frame_Move translates waypoints on connectors between contents", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(frameTestPlugin);
    const frameId = asNodeId("frame");
    const a = asNodeId("a");
    const b = asNodeId("b");
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addNode(
      createNodeRecord({
        id: frameId,
        type: "frame",
        bounds: { x: 0, y: 0, width: 300, height: 200 },
        zIndex: 0,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: a,
        type: "rectangle",
        bounds: { x: 40, y: 40, width: 40, height: 40 },
        zIndex: 1,
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: b,
        type: "rectangle",
        bounds: { x: 160, y: 40, width: 40, height: 40 },
        zIndex: 1,
      }),
    );
    engine.documentStore.addConnector({
      id: connectorId,
      type: "default",
      source: { kind: "port", nodeId: a },
      target: { kind: "port", nodeId: b },
      routing: "straight",
      waypoints: [{ x: 100, y: 20 }],
      zIndex: 2,
      style: {
        stroke: "#000",
        strokeWidth: 1,
        strokeDasharray: "solid",
        opacity: 1,
      },
    });

    applyFrameMove(engine.documentStore, frameId, 15, 5);
    const connector = engine.documentStore.getDocument().connectors[0]!;
    expect(connector.waypoints).toEqual([{ x: 115, y: 25 }]);
    expect(boundsOf(engine, a).x).toBe(55);
    expect(boundsOf(engine, b).x).toBe(175);
  });
});
